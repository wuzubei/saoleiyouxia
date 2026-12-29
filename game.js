/* ==========================================================================
   扫雷游侠 · 游戏逻辑
   纯原生 JavaScript，无任何依赖；直接双击 index.html 即可运行。
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- 常量 ---------- */
  var STORAGE_THEME = 'saoleiyouxia.theme';
  var STORAGE_LEVEL = 'saoleiyouxia.level';
  var DEFAULT_THEME = 'classic';
  var DEFAULT_LEVEL = 'beginner';
  var THEMES = ['classic', 'neon', 'macaron'];

  var LEVELS = {
    beginner: { name: '初级', rows: 9, cols: 9, mines: 10, maxCell: 38 },
    intermediate: { name: '中级', rows: 16, cols: 16, mines: 40, maxCell: 34 },
    expert: { name: '高级', rows: 16, cols: 30, mines: 99, maxCell: 30 }
  };

  var ICONS = {
    flag: '<svg class="icon-flag" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path class="flag-base" d="M4.5 21h8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path class="flag-pole" d="M7 21V3.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path class="flag-cloth" d="M8 4.2 19.2 8 8 12Z" stroke-width="1.2" stroke-linejoin="round"/>' +
      '</svg>',
    mine: '<svg class="icon-mine" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
      '<path d="M12 2.6v4M12 17.4v4M2.6 12h4M17.4 12h4M5.4 5.4l2.8 2.8M15.8 15.8l2.8 2.8M18.6 5.4l-2.8 2.8M8.2 15.8l-2.8 2.8"/>' +
      '</g>' +
      '<circle cx="12" cy="12" r="5.2" fill="currentColor"/>' +
      '<circle cx="10.2" cy="10.2" r="1.4" fill="var(--mine-shine, rgba(255,255,255,.55))"/>' +
      '</svg>',
    wrong: '<svg class="icon-wrong" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M5 5l14 14M19 5 5 19" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>' +
      '</svg>'
  };

  var STATUS_TEXT = {
    idle: '点击任意格开始，首格保证安全。',
    playing: '排雷中：左键翻开，右键插旗。'
  };

  /* ---------- DOM 引用 ---------- */
  var rootEl = document.documentElement;
  var shellEl = document.getElementById('game-shell');
  var boardEl = document.getElementById('board');
  var mineCountEl = document.getElementById('mine-count');
  var timerEl = document.getElementById('timer');
  var restartBtn = document.getElementById('restart');
  var statusEl = document.getElementById('status');
  var boardBadgeEl = document.getElementById('board-badge');
  var windowMetaEl = document.getElementById('window-meta');
  var levelButtons = Array.prototype.slice.call(document.querySelectorAll('#level-switch [data-level]'));
  var themeButtons = Array.prototype.slice.call(document.querySelectorAll('#theme-switch [data-theme]'));

  /* ---------- 游戏状态 ---------- */
  var state = {
    levelKey: DEFAULT_LEVEL,
    themeKey: DEFAULT_THEME,
    rows: 9,
    cols: 9,
    mines: 10,
    cells: [],
    cellEls: [],
    started: false,
    gameOver: false,
    won: false,
    flags: 0,
    revealedSafe: 0,
    elapsed: 0,
    timerId: null,
    startTime: 0,
    leftDownIndex: null,
    rightDownIndex: null,
    chordHandled: false,
    lastRevealedIndex: -1,
    lastRevealedAt: 0
  };

  /* ---------- 本地存储 ---------- */
  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      /* 隐私模式或 file:// 禁用存储时忽略，不影响游戏运行 */
    }
  }

  /* ---------- 小工具 ---------- */
  function padNumber(value) {
    if (value < 0) {
      return '-' + String(Math.min(99, Math.abs(value))).padStart(2, '0');
    }
    return String(Math.min(999, value)).padStart(3, '0');
  }

  function forEachNeighbor(index, callback) {
    var row = Math.floor(index / state.cols);
    var col = index % state.cols;
    for (var dr = -1; dr <= 1; dr++) {
      for (var dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        var nr = row + dr;
        var nc = col + dc;
        if (nr >= 0 && nr < state.rows && nc >= 0 && nc < state.cols) {
          callback(nr * state.cols + nc);
        }
      }
    }
  }

  function cellLabel(index) {
    var cell = state.cells[index];
    var row = Math.floor(index / state.cols) + 1;
    var col = (index % state.cols) + 1;
    var text = '未翻开';
    if (cell.wrongFlag) {
      text = '标记错误';
    } else if (cell.revealed) {
      if (cell.mine) {
        text = cell.exploded ? '引爆的地雷' : '地雷';
      } else if (cell.adjacent > 0) {
        text = '周围有 ' + cell.adjacent + ' 颗地雷';
      } else {
        text = '空白';
      }
    } else if (cell.flagged) {
      text = '已插旗';
    }
    return '第 ' + row + ' 行第 ' + col + ' 列，' + text;
  }

  /* ---------- 界面更新 ---------- */
  function setStatus(text) {
    statusEl.textContent = text;
  }

  function setFace(face) {
    var labels = {
      smile: '重新开始',
      oh: '重新开始',
      win: '获胜，再来一局',
      dead: '踩雷了，重新开始'
    };
    restartBtn.dataset.face = face;
    restartBtn.setAttribute('aria-label', labels[face] || '重新开始');
    restartBtn.title = labels[face] || '重新开始';
  }

  function restoreFace() {
    if (state.gameOver) {
      setFace(state.won ? 'win' : 'dead');
    } else {
      setFace('smile');
    }
  }

  function updateMineCounter() {
    mineCountEl.textContent = padNumber(state.mines - state.flags);
  }

  function updateTimerDisplay() {
    timerEl.textContent = padNumber(state.elapsed);
  }

  function updateProgress() {
    var safeTotal = state.rows * state.cols - state.mines;
    boardBadgeEl.textContent = '已翻开 ' + state.revealedSafe + '/' + safeTotal;
  }

  function updateMeta() {
    var level = LEVELS[state.levelKey];
    windowMetaEl.textContent = level.name + ' · ' + state.rows + ' × ' + state.cols;
  }

  function updateLevelButtons() {
    levelButtons.forEach(function (btn) {
      var active = btn.dataset.level === state.levelKey;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function applyTheme(key, persist) {
    if (THEMES.indexOf(key) === -1) key = DEFAULT_THEME;
    state.themeKey = key;
    rootEl.dataset.theme = key;
    themeButtons.forEach(function (btn) {
      var active = btn.dataset.theme === key;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (persist) writeStorage(STORAGE_THEME, key);
  }

  /* ---------- 计时器 ---------- */
  function stopTimer() {
    if (state.timerId !== null) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function startTimer() {
    stopTimer();
    state.startTime = Date.now();
    state.elapsed = 0;
    updateTimerDisplay();
    state.timerId = window.setInterval(function () {
      if (state.gameOver || !state.started) return;
      var seconds = Math.min(999, Math.floor((Date.now() - state.startTime) / 1000));
      if (seconds !== state.elapsed) {
        state.elapsed = seconds;
        updateTimerDisplay();
      }
    }, 200);
  }

  function finalizeElapsed() {
    if (state.started) {
      state.elapsed = Math.min(999, Math.floor((Date.now() - state.startTime) / 1000));
    } else {
      state.elapsed = 0;
    }
    updateTimerDisplay();
  }

  /* ---------- 开局 ---------- */
  function buildBoard() {
    var level = LEVELS[state.levelKey];
    boardEl.style.setProperty('--cols', String(state.cols));
    boardEl.style.setProperty('--rows', String(state.rows));
    boardEl.style.setProperty('--cell-max', level.maxCell + 'px');
    boardEl.dataset.level = state.levelKey;
    boardEl.setAttribute(
      'aria-label',
      '扫雷棋盘：' + level.name + '，' + state.rows + ' 行 ' + state.cols + ' 列，共 ' + level.mines + ' 颗地雷'
    );

    var fragment = document.createDocumentFragment();
    var elements = [];
    var total = state.rows * state.cols;
    for (var i = 0; i < total; i++) {
      var el = document.createElement('button');
      el.type = 'button';
      el.className = 'cell';
      el.dataset.index = String(i);
      el.setAttribute('role', 'gridcell');
      el.setAttribute('aria-label', cellLabel(i));
      el.tabIndex = -1;
      fragment.appendChild(el);
      elements.push(el);
    }
    boardEl.replaceChildren(fragment);
    state.cellEls = elements;
  }

  function newGame() {
    var level = LEVELS[state.levelKey];
    stopTimer();
    state.rows = level.rows;
    state.cols = level.cols;
    state.mines = level.mines;
    state.cells = [];
    for (var i = 0; i < level.rows * level.cols; i++) {
      state.cells.push({
        mine: false,
        adjacent: 0,
        revealed: false,
        flagged: false,
        exploded: false,
        wrongFlag: false
      });
    }
    state.started = false;
    state.gameOver = false;
    state.won = false;
    state.flags = 0;
    state.revealedSafe = 0;
    state.elapsed = 0;
    state.startTime = 0;
    state.leftDownIndex = null;
    state.rightDownIndex = null;
    state.chordHandled = false;
    state.lastRevealedIndex = -1;
    state.lastRevealedAt = 0;

    buildBoard();
    shellEl.classList.remove('is-won', 'is-lost');
    shellEl.dataset.status = 'idle';
    setFace('smile');
    updateMineCounter();
    updateTimerDisplay();
    updateProgress();
    updateMeta();
    updateLevelButtons();
    setStatus(STATUS_TEXT.idle);
  }

  /* ---------- 布雷：第一次点击后才布置，且首格及周围 8 格无雷 ---------- */
  function placeMines(firstIndex) {
    var rows = state.rows;
    var cols = state.cols;
    var total = rows * cols;
    var safe = {};
    safe[firstIndex] = true;
    var firstRow = Math.floor(firstIndex / cols);
    var firstCol = firstIndex % cols;

    for (var dr = -1; dr <= 1; dr++) {
      for (var dc = -1; dc <= 1; dc++) {
        var nr = firstRow + dr;
        var nc = firstCol + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
          safe[nr * cols + nc] = true;
        }
      }
    }

    var candidates = [];
    for (var i = 0; i < total; i++) {
      if (!safe[i]) candidates.push(i);
    }
    if (candidates.length < state.mines) {
      candidates = [];
      for (var j = 0; j < total; j++) {
        if (j !== firstIndex) candidates.push(j);
      }
    }

    // 部分 Fisher-Yates 洗牌：随机选出 mines 个格子
    for (var k = 0; k < state.mines; k++) {
      var pick = k + Math.floor(Math.random() * (candidates.length - k));
      var tmp = candidates[k];
      candidates[k] = candidates[pick];
      candidates[pick] = tmp;
      state.cells[candidates[k]].mine = true;
    }

    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var index = r * cols + c;
        var cell = state.cells[index];
        if (cell.mine) continue;
        var count = 0;
        forEachNeighbor(index, function (neighborIndex) {
          if (state.cells[neighborIndex].mine) count++;
        });
        cell.adjacent = count;
      }
    }

    state.started = true;
    startTimer();
    setStatus(STATUS_TEXT.playing);
  }

  /* ---------- 渲染单个格子 ---------- */
  function renderRevealed(index) {
    var cell = state.cells[index];
    var el = state.cellEls[index];
    el.classList.remove('pressing', 'denied');
    el.classList.add('revealed');
    el.classList.toggle('exploded', Boolean(cell.exploded));

    if (cell.mine) {
      el.classList.add('mine');
      el.innerHTML = ICONS.mine;
    } else if (cell.adjacent > 0) {
      el.textContent = String(cell.adjacent);
      el.classList.add('n' + cell.adjacent);
    } else {
      el.textContent = '';
      el.classList.add('empty');
    }
    el.setAttribute('aria-label', cellLabel(index));
  }

  function renderFlag(index) {
    var cell = state.cells[index];
    var el = state.cellEls[index];
    if (cell.flagged) {
      el.classList.add('flagged');
      el.innerHTML = ICONS.flag;
    } else {
      el.classList.remove('flagged');
      el.innerHTML = '';
    }
    el.setAttribute('aria-label', cellLabel(index));
  }

  /* ---------- 核心操作 ---------- */
  function revealCell(index) {
    var cell = state.cells[index];
    if (!cell || state.gameOver || cell.revealed || cell.flagged) return;
    if (!state.started) placeMines(index);
    if (cell.mine) {
      loseGame(index);
      return;
    }

    state.lastRevealedIndex = index;
    state.lastRevealedAt = Date.now();

    var stack = [index];
    while (stack.length > 0) {
      var current = stack.pop();
      var currentCell = state.cells[current];
      if (currentCell.revealed || currentCell.flagged || currentCell.mine) continue;
      currentCell.revealed = true;
      state.revealedSafe += 1;
      renderRevealed(current);
      if (currentCell.adjacent === 0) {
        forEachNeighbor(current, function (neighborIndex) {
          var neighbor = state.cells[neighborIndex];
          if (!neighbor.revealed && !neighbor.flagged && !neighbor.mine) {
            stack.push(neighborIndex);
          }
        });
      }
    }

    updateProgress();
    checkWin();
  }

  function toggleFlag(index) {
    var cell = state.cells[index];
    if (!cell || state.gameOver || cell.revealed) return;
    cell.flagged = !cell.flagged;
    state.flags += cell.flagged ? 1 : -1;
    renderFlag(index);
    updateMineCounter();
  }

  function flashDenied(index) {
    var el = state.cellEls[index];
    if (!el) return;
    el.classList.remove('denied');
    void el.offsetWidth;
    el.classList.add('denied');
    window.setTimeout(function () {
      el.classList.remove('denied');
    }, 300);
  }

  function chordCell(index) {
    var cell = state.cells[index];
    if (!cell || state.gameOver || !cell.revealed || cell.adjacent <= 0) return;

    var flagCount = 0;
    var hidden = [];
    forEachNeighbor(index, function (neighborIndex) {
      var neighbor = state.cells[neighborIndex];
      if (neighbor.revealed) return;
      if (neighbor.flagged) flagCount += 1;
      else hidden.push(neighborIndex);
    });

    if (flagCount !== cell.adjacent) {
      flashDenied(index);
      return;
    }
    if (hidden.length === 0) return;

    for (var i = 0; i < hidden.length; i++) {
      if (state.gameOver) break;
      revealCell(hidden[i]);
    }
  }

  function checkWin() {
    if (state.gameOver) return;
    if (state.revealedSafe === state.rows * state.cols - state.mines) {
      winGame();
    }
  }

  function winGame() {
    state.gameOver = true;
    state.won = true;
    stopTimer();
    finalizeElapsed();
    clearInputState();

    for (var i = 0; i < state.cells.length; i++) {
      var cell = state.cells[i];
      if (cell.mine && !cell.flagged) {
        cell.flagged = true;
        state.flags += 1;
        renderFlag(i);
      }
    }

    updateMineCounter();
    updateProgress();
    shellEl.classList.remove('is-lost');
    shellEl.classList.add('is-won');
    shellEl.dataset.status = 'won';
    setFace('win');
    setStatus('扫雷成功！用时 ' + state.elapsed + ' 秒。');
  }

  function loseGame(explodedIndex) {
    state.gameOver = true;
    state.won = false;
    stopTimer();
    finalizeElapsed();
    clearInputState();

    state.cells[explodedIndex].exploded = true;

    for (var i = 0; i < state.cells.length; i++) {
      var cell = state.cells[i];
      var el = state.cellEls[i];
      if (cell.mine) {
        if (!cell.flagged) {
          cell.revealed = true;
          renderRevealed(i);
        }
      } else if (cell.flagged) {
        // 标错的旗：翻开底板 + 旗子 + 红叉
        cell.wrongFlag = true;
        cell.revealed = true;
        el.classList.remove('pressing');
        el.classList.add('revealed', 'wrong-flag');
        el.innerHTML = ICONS.flag + ICONS.wrong;
        el.setAttribute('aria-label', cellLabel(i));
      }
    }

    updateProgress();
    shellEl.classList.remove('is-won');
    shellEl.classList.add('is-lost');
    shellEl.dataset.status = 'lost';
    setFace('dead');
    setStatus('踩雷了！点击笑脸重新开始。');
  }

  /* ---------- 鼠标 / 触控输入状态 ---------- */
  function eventIndex(event) {
    var target = event.target;
    if (!target || typeof target.closest !== 'function') return null;
    var cellEl = target.closest('.cell');
    if (!cellEl || !boardEl.contains(cellEl)) return null;
    var index = Number(cellEl.dataset.index);
    return Number.isInteger(index) ? index : null;
  }

  function clearPressing() {
    var pressed = boardEl.querySelectorAll('.cell.pressing');
    for (var i = 0; i < pressed.length; i++) {
      pressed[i].classList.remove('pressing');
    }
  }

  function clearInputState() {
    state.leftDownIndex = null;
    state.rightDownIndex = null;
    state.chordHandled = false;
    clearPressing();
  }

  function cancelInput() {
    clearInputState();
    if (!state.gameOver) setFace('smile');
    else restoreFace();
  }

  function bindBoardEvents() {
    boardEl.addEventListener('contextmenu', function (event) {
      event.preventDefault();
    });

    boardEl.addEventListener('dragstart', function (event) {
      event.preventDefault();
    });

    boardEl.addEventListener('selectstart', function (event) {
      event.preventDefault();
    });

    boardEl.addEventListener('mousedown', function (event) {
      var index = eventIndex(event);

      if (event.button === 0) {
        if (index === null) return;
        event.preventDefault();
        if (state.gameOver) return;

        // macOS 上 Ctrl+左键 / Cmd+左键 等价于右键：直接插旗，避免误翻开
        if (event.ctrlKey || event.metaKey) {
          toggleFlag(index);
          return;
        }

        if (state.rightDownIndex === index) {
          // 右键先按住、再按左键：和弦
          state.leftDownIndex = index;
          state.chordHandled = true;
          clearPressing();
          chordCell(index);
          return;
        }

        state.leftDownIndex = index;
        state.chordHandled = false;
        clearPressing();
        state.cellEls[index].classList.add('pressing');
        setFace('oh');
        return;
      }

      if (event.button === 2) {
        event.preventDefault();
        if (index === null || state.gameOver) return;

        if (state.leftDownIndex === index) {
          // 左键先按住、再按右键：和弦
          state.rightDownIndex = index;
          state.chordHandled = true;
          clearPressing();
          chordCell(index);
          return;
        }

        state.rightDownIndex = index;
        toggleFlag(index);
        return;
      }

      if (event.button === 1) {
        event.preventDefault();
        if (index !== null && !state.gameOver) chordCell(index);
      }
    });

    document.addEventListener('mouseup', function (event) {
      if (event.button === 0) {
        var index = state.leftDownIndex;
        var upIndex = eventIndex(event);
        state.leftDownIndex = null;
        clearPressing();

        if (index !== null) {
          if (state.rightDownIndex !== null) {
            if (!state.chordHandled && state.rightDownIndex === index && upIndex === index) {
              state.chordHandled = true;
              chordCell(index);
            }
          } else if (!state.chordHandled && upIndex === index && !state.gameOver) {
            revealCell(index);
          }
        }

        if (state.leftDownIndex === null && state.rightDownIndex === null) {
          state.chordHandled = false;
          restoreFace();
        }
        return;
      }

      if (event.button === 2) {
        var rightIndex = state.rightDownIndex;
        var rightUpIndex = eventIndex(event);
        state.rightDownIndex = null;

        if (
          rightIndex !== null &&
          state.leftDownIndex !== null &&
          !state.chordHandled &&
          state.leftDownIndex === rightIndex &&
          rightUpIndex === rightIndex
        ) {
          state.chordHandled = true;
          chordCell(rightIndex);
        }

        if (state.leftDownIndex === null && state.rightDownIndex === null) {
          state.chordHandled = false;
          restoreFace();
        }
      }
    });

    boardEl.addEventListener('dblclick', function (event) {
      var index = eventIndex(event);
      if (index === null || state.gameOver) return;
      event.preventDefault();
      // 双击刚被本次点击翻开的数字格时，只当做翻开，不立刻和弦，避免误触
      if (index === state.lastRevealedIndex && Date.now() - state.lastRevealedAt < 600) return;
      chordCell(index);
    });

    window.addEventListener('blur', cancelInput);
  }

  /* ---------- 控件绑定 ---------- */
  function bindControls() {
    restartBtn.addEventListener('click', function () {
      newGame();
    });

    levelButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.dataset.level;
        if (!LEVELS[key]) return;
        state.levelKey = key;
        writeStorage(STORAGE_LEVEL, key);
        newGame();
      });
    });

    themeButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.dataset.theme;
        if (THEMES.indexOf(key) === -1) return;
        if (key === state.themeKey) return;
        applyTheme(key, true);
        newGame();
      });
    });
  }

  /* ---------- 调试 / 自动化测试接口（仅在 URL 带 ?debug 时挂载） ---------- */
  function installDebugApi() {
    var params = new URLSearchParams(window.location.search);
    if (!params.has('debug')) return;

    window.__saoleiDebug = {
      getState: function () {
        return {
          level: state.levelKey,
          theme: state.themeKey,
          rows: state.rows,
          cols: state.cols,
          mines: state.mines,
          started: state.started,
          gameOver: state.gameOver,
          won: state.won,
          flags: state.flags,
          revealedSafe: state.revealedSafe,
          elapsed: state.elapsed,
          remaining: state.mines - state.flags,
          cells: state.cells.map(function (cell, index) {
            return {
              index: index,
              mine: cell.mine,
              adjacent: cell.adjacent,
              revealed: cell.revealed,
              flagged: cell.flagged,
              exploded: cell.exploded,
              wrongFlag: cell.wrongFlag
            };
          })
        };
      },
      cellRect: function (index) {
        var el = state.cellEls[index];
        if (!el) return null;
        var rect = el.getBoundingClientRect();
        return {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height
        };
      },
      newGame: function () {
        newGame();
      }
    };
  }

  /* ---------- 初始化 ---------- */
  function init() {
    var savedTheme = readStorage(STORAGE_THEME);
    var savedLevel = readStorage(STORAGE_LEVEL);

    state.themeKey = THEMES.indexOf(savedTheme) !== -1 ? savedTheme : DEFAULT_THEME;
    state.levelKey = Object.prototype.hasOwnProperty.call(LEVELS, savedLevel) ? savedLevel : DEFAULT_LEVEL;

    bindBoardEvents();
    bindControls();
    applyTheme(state.themeKey, false);
    newGame();
    installDebugApi();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
