(() => {
  const sidebar = document.getElementById('sidebar');
  const sidebarBackdrop = document.getElementById('sidebar-backdrop');
  const menuToggle = document.getElementById('menu-toggle');
  const sidebarClose = document.getElementById('sidebar-close');
  const navItems = Array.from(document.querySelectorAll('.nav-item'));
  const countToday = document.getElementById('count-today');
  const countUpcoming = document.getElementById('count-upcoming');
  const countCompleted = document.getElementById('count-completed');
  const progressValue = document.getElementById('progress-value');
  const progressBar = document.getElementById('progress-bar');
  const progressCaption = document.getElementById('progress-caption');

  const viewTitle = document.getElementById('view-title');
  const viewSubtitle = document.getElementById('view-subtitle');
  const clearCompletedButton = document.getElementById('clear-completed');
  const form = document.getElementById('todo-form');
  const input = document.getElementById('todo-input');
  const dateInput = document.getElementById('todo-date');
  const chipToday = document.getElementById('chip-today');
  const chipTomorrow = document.getElementById('chip-tomorrow');
  const addButton = document.getElementById('add-button');
  const errorMessage = document.getElementById('error-message');
  const todoGrid = document.getElementById('todo-grid');
  const emptyState = document.getElementById('empty-state');
  const emptyTitle = document.getElementById('empty-title');
  const emptyText = document.getElementById('empty-text');

  function formatLocalDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getTodayKey() {
    return formatLocalDateKey(new Date());
  }

  function getTomorrowKey() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return formatLocalDateKey(d);
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function formatShortDate(key) {
    return parseDateKey(key).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  }

  function formatTodayHeading() {
    return new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  }

  const state = {
    todos: [],
    view: 'today',
    selectedDate: getTodayKey(),
  };

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = !message;
  }

  function setSidebarOpen(open) {
    sidebar.classList.toggle('is-open', open);
    sidebarBackdrop.hidden = !open;
    menuToggle.setAttribute('aria-expanded', String(open));
  }

  function syncDateControls() {
    const todayKey = getTodayKey();
    const tomorrowKey = getTomorrowKey();
    dateInput.value = state.selectedDate;
    chipToday.classList.toggle('is-selected', state.selectedDate === todayKey);
    chipTomorrow.classList.toggle('is-selected', state.selectedDate === tomorrowKey);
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

  function classifyTodos() {
    const todayKey = getTodayKey();
    const today = [];
    const upcoming = [];
    const completed = [];

    for (const todo of state.todos) {
      if (todo.completed) {
        completed.push(todo);
        continue;
      }
      if (todo.dueDate && todo.dueDate > todayKey) {
        upcoming.push(todo);
      } else {
        today.push(todo);
      }
    }

    today.sort((a, b) => {
      const aDate = a.dueDate || todayKey;
      const bDate = b.dueDate || todayKey;
      if (aDate !== bDate) return aDate.localeCompare(bDate);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    upcoming.sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    completed.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    return { today, upcoming, completed };
  }

  function createSvgIcon(paths, size = 16) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  function getBadgeInfo(todo, todayKey, tomorrowKey) {
    if (todo.completed) {
      return { text: 'Completed', className: 'due-badge is-completed', icon: ['m5 12.5 4.5 4.5L19 7.5'] };
    }
    if (!todo.dueDate || todo.dueDate === todayKey) {
      return { text: 'Today', className: 'due-badge is-today', icon: ['M12 6v6l4 2'] };
    }
    if (todo.dueDate < todayKey) {
      return {
        text: `Overdue · ${formatShortDate(todo.dueDate)}`,
        className: 'due-badge is-overdue',
        icon: ['M12 8v4', 'M12 16h.01'],
      };
    }
    if (todo.dueDate === tomorrowKey) {
      return { text: 'Tomorrow', className: 'due-badge', icon: ['M3 10h18'] };
    }
    return { text: formatShortDate(todo.dueDate), className: 'due-badge', icon: ['M3 10h18'] };
  }

  function render() {
    const todayKey = getTodayKey();
    const tomorrowKey = getTomorrowKey();
    const { today, upcoming, completed } = classifyTodos();

    countToday.textContent = String(today.length);
    countUpcoming.textContent = String(upcoming.length);
    countCompleted.textContent = String(completed.length);

    const total = state.todos.length;
    const pct = total === 0 ? 0 : Math.round((completed.length / total) * 100);
    progressValue.textContent = `${pct}%`;
    progressBar.style.width = `${pct}%`;
    if (total === 0) {
      progressCaption.textContent = 'No tasks yet';
    } else {
      progressCaption.textContent = `${completed.length} of ${total} completed`;
    }

    for (const item of navItems) {
      const isActive = item.dataset.view === state.view;
      item.classList.toggle('is-active', isActive);
      if (isActive) {
        item.setAttribute('aria-current', 'page');
      } else {
        item.removeAttribute('aria-current');
      }
    }

    const viewMeta = {
      today: {
        title: 'Today',
        subtitle: `${formatTodayHeading()} · ${today.length} ${today.length === 1 ? 'task' : 'tasks'}`,
        list: today,
        emptyTitle: "You're all set for today",
        emptyText: 'Add a task above to stay on top of your day.',
      },
      upcoming: {
        title: 'Upcoming',
        subtitle: `${upcoming.length} scheduled ${upcoming.length === 1 ? 'task' : 'tasks'}`,
        list: upcoming,
        emptyTitle: 'Nothing scheduled ahead',
        emptyText: 'Pick Tomorrow or a future date when adding a task.',
      },
      completed: {
        title: 'Completed',
        subtitle: `${completed.length} finished ${completed.length === 1 ? 'task' : 'tasks'}`,
        list: completed,
        emptyTitle: 'No completed tasks yet',
        emptyText: 'Check off a task card and it will appear here.',
      },
    };

    const current = viewMeta[state.view];
    viewTitle.textContent = current.title;
    viewSubtitle.textContent = current.subtitle;
    clearCompletedButton.hidden = !(state.view === 'completed' && completed.length > 0);
    form.hidden = state.view === 'completed';

    todoGrid.textContent = '';

    for (const todo of current.list) {
      const card = document.createElement('article');
      card.className = `todo-card${todo.completed ? ' is-completed' : ''}`;
      card.dataset.id = todo.id;

      const top = document.createElement('div');
      top.className = 'card-top';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'todo-checkbox';
      checkbox.id = `todo-${todo.id}`;
      checkbox.checked = todo.completed;
      checkbox.setAttribute('aria-label', `Mark "${todo.title}" as ${todo.completed ? 'incomplete' : 'complete'}`);
      checkbox.addEventListener('change', () => toggleTodo(todo.id, checkbox.checked));

      const title = document.createElement('label');
      title.className = 'todo-title';
      title.setAttribute('for', checkbox.id);
      title.textContent = todo.title;

      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'delete-button';
      deleteButton.setAttribute('aria-label', `Delete "${todo.title}"`);
      deleteButton.title = 'Delete task';
      deleteButton.appendChild(
        createSvgIcon([
          'M3 6h18',
          'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2',
          'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
          'M10 11v6',
          'M14 11v6',
        ])
      );
      deleteButton.addEventListener('click', () => deleteTodo(todo.id, deleteButton));

      top.append(checkbox, title, deleteButton);

      const footer = document.createElement('div');
      footer.className = 'card-footer';

      const badgeInfo = getBadgeInfo(todo, todayKey, tomorrowKey);
      const badge = document.createElement('span');
      badge.className = badgeInfo.className;
      badge.appendChild(createSvgIcon(badgeInfo.icon, 13));
      const badgeLabel = document.createElement('span');
      badgeLabel.textContent = badgeInfo.text;
      badge.appendChild(badgeLabel);

      footer.appendChild(badge);
      card.append(top, footer);
      todoGrid.appendChild(card);
    }

    if (current.list.length === 0) {
      emptyTitle.textContent = current.emptyTitle;
      emptyText.textContent = current.emptyText;
      emptyState.hidden = false;
      todoGrid.hidden = true;
    } else {
      emptyState.hidden = true;
      todoGrid.hidden = false;
    }
  }

  async function loadTodos() {
    try {
      showError('');
      state.todos = await request('/api/todos');
      render();
    } catch (err) {
      viewSubtitle.textContent = 'Unavailable';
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

    const dueDate = state.selectedDate || getTodayKey();
    addButton.disabled = true;
    showError('');

    try {
      const created = await request('/api/todos', {
        method: 'POST',
        body: { title, dueDate },
      });
      state.todos.unshift(created);
      input.value = '';

      const todayKey = getTodayKey();
      if (dueDate > todayKey && state.view !== 'upcoming') {
        state.view = 'upcoming';
      } else if (dueDate <= todayKey && state.view === 'completed') {
        state.view = 'today';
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

  chipToday.addEventListener('click', () => {
    state.selectedDate = getTodayKey();
    syncDateControls();
  });

  chipTomorrow.addEventListener('click', () => {
    state.selectedDate = getTomorrowKey();
    syncDateControls();
  });

  dateInput.addEventListener('change', () => {
    if (dateInput.value) {
      state.selectedDate = dateInput.value;
    } else {
      state.selectedDate = getTodayKey();
    }
    syncDateControls();
  });

  for (const item of navItems) {
    item.addEventListener('click', () => {
      state.view = item.dataset.view;
      if (state.view === 'upcoming' && state.selectedDate <= getTodayKey()) {
        state.selectedDate = getTomorrowKey();
      } else if (state.view === 'today' && state.selectedDate > getTodayKey()) {
        state.selectedDate = getTodayKey();
      }
      syncDateControls();
      render();
      setSidebarOpen(false);
    });
  }

  menuToggle.addEventListener('click', () => setSidebarOpen(true));
  sidebarClose.addEventListener('click', () => setSidebarOpen(false));
  sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));
  clearCompletedButton.addEventListener('click', clearCompleted);

  syncDateControls();
  loadTodos();
})();
