(() => {
  const form = document.getElementById('todo-form');
  const input = document.getElementById('todo-input');
  const addButton = document.getElementById('add-button');
  const errorMessage = document.getElementById('error-message');
  const taskCount = document.getElementById('task-count');
  const controls = document.getElementById('controls');
  const filterButtons = Array.from(document.querySelectorAll('.filter-button'));
  const clearCompletedButton = document.getElementById('clear-completed');
  const todoList = document.getElementById('todo-list');
  const emptyState = document.getElementById('empty-state');

  const state = {
    todos: [],
    filter: 'all',
  };

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = !message;
  }

  async function request(url, options = {}) {
    const config = {
      headers: {},
      ...options,
    };
    if (config.body !== undefined) {
      config.headers['Content-Type'] = 'application/json';
      config.body = JSON.stringify(config.body);
    }

    const response = await fetch(url, config);
    if (response.status === 204) {
      return null;
    }

    let data = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await response.json();
    }

    if (!response.ok) {
      throw new Error((data && data.error) || 'Something went wrong. Please try again.');
    }
    return data;
  }

  function getVisibleTodos() {
    if (state.filter === 'active') {
      return state.todos.filter((todo) => !todo.completed);
    }
    if (state.filter === 'completed') {
      return state.todos.filter((todo) => todo.completed);
    }
    return state.todos;
  }

  function createDeleteIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    const paths = [
      'M3 6h18',
      'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2',
      'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
      'M10 11v6',
      'M14 11v6',
    ];
    for (const d of paths) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  function render() {
    const total = state.todos.length;
    const completed = state.todos.filter((todo) => todo.completed).length;
    const remaining = total - completed;

    if (total === 0) {
      taskCount.textContent = 'No tasks';
    } else {
      const unit = remaining === 1 ? 'task' : 'tasks';
      taskCount.textContent = `${remaining} ${unit} remaining`;
    }

    controls.hidden = total === 0;
    clearCompletedButton.hidden = completed === 0;

    for (const button of filterButtons) {
      const isActive = button.dataset.filter === state.filter;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    }

    const visible = getVisibleTodos();
    todoList.textContent = '';

    for (const todo of visible) {
      const item = document.createElement('li');
      item.className = `todo-item${todo.completed ? ' is-completed' : ''}`;
      item.dataset.id = todo.id;

      const label = document.createElement('label');
      label.className = 'todo-label';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'todo-checkbox';
      checkbox.checked = todo.completed;
      checkbox.setAttribute('aria-label', `Mark "${todo.title}" as ${todo.completed ? 'incomplete' : 'complete'}`);
      checkbox.addEventListener('change', () => toggleTodo(todo.id, checkbox.checked));

      const title = document.createElement('span');
      title.className = 'todo-title';
      title.textContent = todo.title;

      label.append(checkbox, title);

      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'delete-button';
      deleteButton.setAttribute('aria-label', `Delete "${todo.title}"`);
      deleteButton.title = 'Delete task';
      deleteButton.appendChild(createDeleteIcon());
      deleteButton.addEventListener('click', () => deleteTodo(todo.id, deleteButton));

      item.append(label, deleteButton);
      todoList.appendChild(item);
    }

    if (visible.length === 0) {
      const messages = {
        all: 'No tasks yet. Add one above to get started.',
        active: 'All caught up — no active tasks.',
        completed: 'No completed tasks yet.',
      };
      emptyState.textContent = messages[state.filter];
      emptyState.hidden = false;
    } else {
      emptyState.hidden = true;
    }
  }

  async function loadTodos() {
    try {
      showError('');
      state.todos = await request('/api/todos');
      render();
    } catch (err) {
      taskCount.textContent = 'Unavailable';
      showError(err.message);
    }
  }

  async function addTodo(event) {
    event.preventDefault();
    const title = input.value.trim();

    if (!title) {
      showError('Please enter a task title.');
      input.focus();
      return;
    }

    addButton.disabled = true;
    showError('');

    try {
      const created = await request('/api/todos', {
        method: 'POST',
        body: { title },
      });
      state.todos.unshift(created);
      input.value = '';
      if (state.filter === 'completed') {
        state.filter = 'all';
      }
      render();
      input.focus();
    } catch (err) {
      showError(err.message);
    } finally {
      addButton.disabled = false;
    }
  }

  async function toggleTodo(id, completed) {
    const todo = state.todos.find((item) => item.id === id);
    if (!todo) return;

    const previous = todo.completed;
    todo.completed = completed;
    showError('');
    render();

    try {
      const updated = await request(`/api/todos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { completed },
      });
      todo.completed = updated.completed;
      render();
    } catch (err) {
      todo.completed = previous;
      showError(err.message);
      render();
    }
  }

  async function deleteTodo(id, button) {
    button.disabled = true;
    showError('');

    try {
      await request(`/api/todos/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      state.todos = state.todos.filter((item) => item.id !== id);
      render();
    } catch (err) {
      button.disabled = false;
      showError(err.message);
    }
  }

  async function clearCompleted() {
    clearCompletedButton.disabled = true;
    showError('');

    try {
      const result = await request('/api/todos?completed=true', {
        method: 'DELETE',
      });
      state.todos = result.todos;
      render();
    } catch (err) {
      showError(err.message);
    } finally {
      clearCompletedButton.disabled = false;
    }
  }

  form.addEventListener('submit', addTodo);
  input.addEventListener('input', () => {
    if (!errorMessage.hidden && input.value.trim()) {
      showError('');
    }
  });

  for (const button of filterButtons) {
    button.addEventListener('click', () => {
      state.filter = button.dataset.filter;
      render();
    });
  }

  clearCompletedButton.addEventListener('click', clearCompleted);

  loadTodos();
})();
