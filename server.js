const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'todos.json');
const MAX_BODY_BYTES = 64 * 1024;
const MAX_TITLE_LENGTH = 200;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

let storeLock = Promise.resolve();

function withStoreLock(task) {
  const result = storeLock.then(task, task);
  storeLock = result.catch(() => {});
  return result;
}

async function ensureDataFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch (err) {
    if (err.code === 'ENOENT') {
      await fs.writeFile(DATA_FILE, '[]\n', 'utf8');
      return;
    }
    throw err;
  }
}

async function readTodos() {
  await ensureDataFile();
  const raw = await fs.readFile(DATA_FILE, 'utf8');
  if (!raw.trim()) {
    return [];
  }
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [];
}

async function writeTodos(todos) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tempFile, `${JSON.stringify(todos, null, 2)}\n`, 'utf8');
  await fs.rename(tempFile, DATA_FILE);
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new HttpError(400, 'Malformed URL encoding.');
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendNoContent(res) {
  res.writeHead(204);
  res.end();
}

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        fail(new HttpError(413, 'Request body is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new HttpError(400, 'Expected a JSON object.'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new HttpError(400, 'Invalid JSON payload.'));
      }
    });

    req.on('error', () => {
      fail(new HttpError(400, 'Failed to read request body.'));
    });
  });
}

function validateTitle(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Task title must be a string.');
  }
  const title = value.trim();
  if (!title) {
    throw new HttpError(400, 'Task title cannot be empty.');
  }
  if (title.length > MAX_TITLE_LENGTH) {
    throw new HttpError(400, `Task title must be ${MAX_TITLE_LENGTH} characters or fewer.`);
  }
  return title;
}

function validateDueDate(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Due date must be a YYYY-MM-DD string or null.');
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new HttpError(400, 'Due date must use YYYY-MM-DD format.');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new HttpError(400, 'Due date is not a valid calendar date.');
  }
  return trimmed;
}

async function handleApi(req, res, url) {
  const { pathname, searchParams } = url;

  if (pathname === '/api/todos') {
    if (req.method === 'GET') {
      const todos = await readTodos();
      sendJson(res, 200, todos);
      return;
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const title = validateTitle(body.title);
      const dueDate = Object.prototype.hasOwnProperty.call(body, 'dueDate')
        ? validateDueDate(body.dueDate)
        : null;
      const newTodo = await withStoreLock(async () => {
        const todos = await readTodos();
        const todo = {
          id: crypto.randomUUID(),
          title,
          completed: false,
          dueDate,
          createdAt: new Date().toISOString(),
        };
        todos.unshift(todo);
        await writeTodos(todos);
        return todo;
      });
      sendJson(res, 201, newTodo);
      return;
    }

    if (req.method === 'DELETE' && searchParams.get('completed') === 'true') {
      const result = await withStoreLock(async () => {
        const todos = await readTodos();
        const remaining = todos.filter((todo) => !todo.completed);
        const deletedCount = todos.length - remaining.length;
        if (deletedCount > 0) {
          await writeTodos(remaining);
        }
        return { deletedCount, todos: remaining };
      });
      sendJson(res, 200, result);
      return;
    }

    throw new HttpError(405, 'Method not allowed.');
  }

  const todoMatch = /^\/api\/todos\/([^/]+)$/.exec(pathname);
  if (todoMatch) {
    const id = safeDecode(todoMatch[1]);

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const hasTitle = Object.prototype.hasOwnProperty.call(body, 'title');
      const hasCompleted = Object.prototype.hasOwnProperty.call(body, 'completed');
      const hasDueDate = Object.prototype.hasOwnProperty.call(body, 'dueDate');

      if (!hasTitle && !hasCompleted && !hasDueDate) {
        throw new HttpError(400, 'Provide a title, dueDate, or completed status to update.');
      }

      const nextTitle = hasTitle ? validateTitle(body.title) : undefined;
      if (hasCompleted && typeof body.completed !== 'boolean') {
        throw new HttpError(400, 'Completed status must be a boolean.');
      }
      const nextDueDate = hasDueDate ? validateDueDate(body.dueDate) : undefined;

      const updated = await withStoreLock(async () => {
        const todos = await readTodos();
        const todo = todos.find((item) => item.id === id);
        if (!todo) {
          throw new HttpError(404, 'Task not found.');
        }

        if (hasTitle) {
          todo.title = nextTitle;
        }
        if (hasCompleted) {
          todo.completed = body.completed;
        }
        if (hasDueDate) {
          todo.dueDate = nextDueDate;
        }

        await writeTodos(todos);
        return todo;
      });
      sendJson(res, 200, updated);
      return;
    }

    if (req.method === 'DELETE') {
      await withStoreLock(async () => {
        const todos = await readTodos();
        const index = todos.findIndex((item) => item.id === id);
        if (index === -1) {
          throw new HttpError(404, 'Task not found.');
        }
        todos.splice(index, 1);
        await writeTodos(todos);
      });
      sendNoContent(res);
      return;
    }

    throw new HttpError(405, 'Method not allowed.');
  }

  throw new HttpError(404, 'Endpoint not found.');
}

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new HttpError(405, 'Method not allowed.');
  }

  const requestPath = url.pathname === '/' ? '/index.html' : safeDecode(url.pathname);
  const safePath = path.resolve(PUBLIC_DIR, `.${path.sep}${requestPath.replace(/^[/\\]+/, '')}`);

  if (!safePath.startsWith(PUBLIC_DIR + path.sep)) {
    throw new HttpError(403, 'Forbidden.');
  }

  let data;
  try {
    const stat = await fs.stat(safePath);
    if (!stat.isFile()) {
      throw new HttpError(404, 'Not found.');
    }
    data = await fs.readFile(safePath);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err.code === 'ENOENT') {
      throw new HttpError(404, 'Not found.');
    }
    throw err;
  }

  const ext = path.extname(safePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': data.length,
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(data);
}

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      await serveStatic(req, res, url);
    }
  } catch (err) {
    const isBadUrl = err instanceof TypeError && err.code === 'ERR_INVALID_URL';
    const statusCode = err instanceof HttpError ? err.statusCode : isBadUrl ? 400 : 500;
    const message = err instanceof HttpError ? err.message : isBadUrl ? 'Invalid URL.' : 'Internal server error.';

    if (statusCode === 500) {
      console.error(err);
    }

    if (res.headersSent) {
      res.end();
      return;
    }

    const isApi = url ? url.pathname.startsWith('/api/') : (req.url || '').startsWith('/api/');
    if (isApi) {
      sendJson(res, statusCode, { error: message });
    } else {
      res.writeHead(statusCode, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(message);
    }
  }
});

ensureDataFile()
  .then(() => {
    server.listen(PORT, HOST, () => {
      console.log(`Todo app running at http://${HOST}:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize storage:', err);
    process.exit(1);
  });

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down...`);
  server.close(() => {
    storeLock.finally(() => process.exit(0));
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
