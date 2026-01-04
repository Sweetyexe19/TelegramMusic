// Content Script для интеграции с Telegram Web
(function() {
  'use strict';

  // Ожидание загрузки Telegram Web
  function waitForElement(selector, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const element = document.querySelector(selector);
      if (element) {
        resolve(element);
        return;
      }

      const observer = new MutationObserver((mutations, obs) => {
        const element = document.querySelector(selector);
        if (element) {
          obs.disconnect();
          resolve(element);
        }
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true
      });

      setTimeout(() => {
        observer.disconnect();
        reject(new Error(`Element ${selector} not found`));
      }, timeout);
    });
  }

  // Добавление вкладки музыки
  async function addMusicTab() {
    try {
      // Добавление кнопки музыки в верхнюю панель
      setTimeout(() => addMusicButtonToHeader(), 1000);
      
      // Ожидание появления навигации Telegram - пробуем разные селекторы для /k/ и /a/
      let sidebar = null;
      const sidebarSelectors = [
        '.LeftColumn',
        '.left-column',
        '.sidebar',
        '[class*="Sidebar"]',
        '[class*="sidebar"]',
        '[class*="LeftColumn"]',
        'nav',
        '[role="navigation"]'
      ];

      for (const selector of sidebarSelectors) {
        try {
          sidebar = await waitForElement(selector, 3000);
          if (sidebar) break;
        } catch (e) {
          continue;
        }
      }

      if (!sidebar) {
        sidebar = document.querySelector('.LeftColumn') || 
                  document.querySelector('.left-column') ||
                  document.querySelector('[class*="Sidebar"]') ||
                  document.body;
      }

      // Проверка, не добавлена ли уже кнопка
      if (document.querySelector('.tgmusic-tab-button')) {
        return;
      }

      // Создание кнопки вкладки музыки в сайдбаре
      const musicTabButton = document.createElement('div');
      musicTabButton.className = 'tgmusic-tab-button';
      musicTabButton.innerHTML = `
        <div class="tgmusic-tab-icon">🎵</div>
        <div class="tgmusic-tab-label">Музыка</div>
      `;
      musicTabButton.addEventListener('click', () => {
        showMusicTab();
      });

      // Добавление кнопки в навигацию - пробуем разные места
      const sidebarContent = sidebar.querySelector('.sidebar-header') || 
                            sidebar.querySelector('[class*="header"]') ||
                            sidebar.querySelector('nav') ||
                            sidebar.querySelector('ul') ||
                            sidebar.querySelector('div > div') ||
                            sidebar;
      
      if (sidebarContent && sidebarContent !== document.body) {
        sidebarContent.appendChild(musicTabButton);
      }

      // Создание контейнера для вкладки музыки (гарантируем создание)
      let musicContainer = document.getElementById('tgmusic-container');
      if (!musicContainer) {
        musicContainer = document.createElement('div');
        musicContainer.id = 'tgmusic-container';
        musicContainer.style.display = 'none';
        document.body.appendChild(musicContainer);

        // Инициализация вкладки музыки
        initMusicTab(musicContainer);
      }
      
      // Создание мини-плеера в верхней панели
      if (!document.getElementById('tgmusic-mini-player')) {
        createMiniPlayer();
      }
    } catch (error) {
      console.error('Error adding music tab:', error);
      // Fallback: создание плавающей кнопки
      if (!document.getElementById('tgmusic-float-button')) {
        createFloatingButton();
      }
    }
  }

  // Добавление кнопки музыки в верхнюю панель
  function addMusicButtonToHeader() {
    // Проверка, не добавлена ли кнопка уже
    if (document.getElementById('tgmusic-header-button')) {
      return;
    }

    // Поиск верхней панели Telegram для разных версий
    const version = getTelegramVersion();
    let header = null;

    if (version === 'a') {
      // Для версии /a/ ищем специфичные элементы
      const aHeaderSelectors = [
        '[class*="Header"]',
        '[class*="header"]',
        'header',
        '[role="banner"]',
        '[class*="Navbar"]',
        '[class*="navbar"]'
      ];

      for (const selector of aHeaderSelectors) {
        const elements = document.querySelectorAll(selector);
        for (const el of elements) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 10 && rect.height > 0 && rect.width > 200) {
            header = el;
            break;
          }
        }
        if (header) break;
      }

      // Ищем элемент в начале body с высоким z-index
      if (!header) {
        const bodyChildren = Array.from(document.body.children);
        for (const child of bodyChildren) {
          const rect = child.getBoundingClientRect();
          const styles = window.getComputedStyle(child);
          if (rect.top <= 50 && parseFloat(styles.zIndex) > 100) {
            header = child;
            break;
          }
        }
      }
    } else {
      // Для версии /k/ и других
      const headerSelectors = [
        'header',
        '.Header',
        '.header',
        '[class*="Header"]',
        '.top-bar',
        '.navigation-bar',
        '[class*="navbar"]',
        '[class*="NavBar"]'
      ];

      for (const selector of headerSelectors) {
        header = document.querySelector(selector);
        if (header) break;
      }
    }

    // Если не найдено, ищем по структуре
    if (!header) {
      const allElements = document.querySelectorAll('[class*="header"], [class*="Header"], [class*="nav"], [class*="Nav"]');
      for (const el of allElements) {
        const rect = el.getBoundingClientRect();
        if (rect.top <= 10 && rect.width > 100) {
          header = el;
          break;
        }
      }
    }

    // Если все еще не найдено, создаем плавающую кнопку
    if (!header || header === document.body) {
      if (!document.getElementById('tgmusic-float-button')) {
        createFloatingButton();
      }
      return;
    }

    // Создание кнопки музыки
    const musicButton = document.createElement('button');
    musicButton.id = 'tgmusic-header-button';
    musicButton.className = 'tgmusic-header-button';
    musicButton.innerHTML = '🎵';
    musicButton.title = 'Музыка';
    musicButton.setAttribute('aria-label', 'Музыка');
    musicButton.addEventListener('click', () => {
      showMusicTab();
    });

    // Поиск места для вставки (рядом с профилями или поиском)
    const profiles = header.querySelector('[class*="profile"]') || 
                    header.querySelector('[class*="avatar"]') ||
                    header.querySelector('[class*="Profile"]') ||
                    header.querySelector('[class*="Avatar"]') ||
                    header.querySelector('[class*="user"]') ||
                    header.querySelector('[class*="User"]');
    
    const searchBar = header.querySelector('input[type="search"]') ||
                     header.querySelector('input[placeholder*="Search"]') ||
                     header.querySelector('input[placeholder*="Поиск"]') ||
                     header.querySelector('input[type="text"]');
    
    // Попытка найти контейнер для кнопок
    let buttonContainer = header.querySelector('[class*="button"]') ||
                         header.querySelector('[class*="action"]') ||
                         header.querySelector('[class*="controls"]') ||
                         header.querySelector('div[style*="flex"]') ||
                         header.lastElementChild;

    if (profiles && profiles.parentNode) {
      // Вставляем перед профилями
      try {
        profiles.parentNode.insertBefore(musicButton, profiles);
      } catch (e) {
        header.appendChild(musicButton);
      }
    } else if (searchBar && searchBar.parentNode) {
      // Вставляем рядом с поиском
      try {
        const searchContainer = searchBar.parentNode;
        if (searchContainer.nextSibling) {
          searchContainer.parentNode.insertBefore(musicButton, searchContainer.nextSibling);
        } else {
          searchContainer.parentNode.appendChild(musicButton);
        }
      } catch (e) {
        header.appendChild(musicButton);
      }
    } else if (buttonContainer && buttonContainer !== document.body) {
      // Вставляем в контейнер кнопок
      try {
        buttonContainer.appendChild(musicButton);
      } catch (e) {
        header.appendChild(musicButton);
      }
    } else {
      // Просто добавляем в конец header
      header.appendChild(musicButton);
    }
  }

  // Функция для определения версии Telegram
  function getTelegramVersion() {
    const path = window.location.pathname;
    if (path.includes('/k/')) {
      return 'k';
    } else if (path.includes('/a/')) {
      return 'a';
    }
    return 'default';
  }

  // Создание мини-плеера
  function createMiniPlayer() {
    // Проверка, не создан ли уже мини-плеер
    if (document.getElementById('tgmusic-mini-player')) {
      return;
    }
    
    const miniPlayer = document.createElement('div');
    miniPlayer.id = 'tgmusic-mini-player';
    miniPlayer.className = 'tgmusic-mini-player';
    miniPlayer.style.display = 'none';
    miniPlayer.innerHTML = `
      <div class="tgmusic-mini-info" id="tgmusic-mini-info">
        <img id="tgmusic-mini-thumbnail" class="tgmusic-mini-thumbnail" src="" alt="">
        <div class="tgmusic-mini-details">
          <div id="tgmusic-mini-title" class="tgmusic-mini-title"></div>
          <div id="tgmusic-mini-artist" class="tgmusic-mini-artist"></div>
        </div>
      </div>
      <div class="tgmusic-mini-progress-container">
        <div class="tgmusic-mini-progress-bar">
          <div id="tgmusic-mini-progress" class="tgmusic-mini-progress"></div>
        </div>
        <div class="tgmusic-mini-time">
          <span id="tgmusic-mini-current-time">0:00</span> / <span id="tgmusic-mini-total-time">0:00</span>
        </div>
      </div>
      <div class="tgmusic-mini-controls">
        <button id="tgmusic-mini-prev" class="tgmusic-mini-btn" title="Предыдущий">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M13 2.5L5 7.119V3H3v10h2V8.881l8 4.619z"></path></svg>
        </button>
        <button id="tgmusic-mini-play-pause" class="tgmusic-mini-btn tgmusic-mini-btn-main" title="Воспроизвести/Пауза">
          <svg id="tgmusic-mini-play-icon" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M3 1.713a.7.7 0 011.05-.607l10.89 6.288a.7.7 0 010 1.212L4.05 14.894A.7.7 0 013 14.288V1.713z"></path></svg>
          <svg id="tgmusic-mini-pause-icon" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" style="display: none;"><path d="M2.7 1a.7.7 0 00-.7.7v12.6a.7.7 0 00.7.7h2.6a.7.7 0 00.7-.7V1.7a.7.7 0 00-.7-.7H2.7zm8 0a.7.7 0 00-.7.7v12.6a.7.7 0 00.7.7h2.6a.7.7 0 00.7-.7V1.7a.7.7 0 00-.7-.7h-2.6z"></path></svg>
        </button>
        <button id="tgmusic-mini-next" class="tgmusic-mini-btn" title="Следующий">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M11 3v4.119L3 2.5v11l8-4.619V13h2V3z"></path></svg>
        </button>
        <div class="tgmusic-mini-volume-container">
          <button id="tgmusic-mini-volume-btn" class="tgmusic-mini-btn" title="Громкость">
          <svg id="tgmusic-mini-volume-icon" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M9.741.85a.75.75 0 01.375.65v13a.75.75 0 01-1.125.65l-4.28-2.517a.75.75 0 00-.375-.65H2.75A1.75 1.75 0 011 10.75v-5.5A1.75 1.75 0 012.75 3.5h1.592a.75.75 0 00.375-.65L9.216.851a.75.75 0 01.525-.001zM5.765 4.987L9 7.071v1.858L5.765 11.013a.75.75 0 01-.515.21H2.75A.25.25 0 012.5 11v-5.5a.25.25 0 01.25-.25h2.5a.75.75 0 01.515.237z"></path></svg>
        </button>
          <input type="range" id="tgmusic-mini-volume" class="tgmusic-mini-volume" min="0" max="100" value="100">
        </div>
        <button id="tgmusic-mini-expand" class="tgmusic-mini-btn" title="Развернуть">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v10.5A1.75 1.75 0 0113.25 15H2.75A1.75 1.75 0 011 13.25V2.75zm1.75-.25a.25.25 0 00-.25.25v10.5c0 .138.112.25.25.25h10.5a.25.25 0 00.25-.25V2.75a.25.25 0 00-.25-.25H2.75z"></path><path d="M6.22 4.22a.75.75 0 011.06 0L8 4.94l.72-.72a.75.75 0 111.06 1.06L9.06 6l.72.72a.75.75 0 11-1.06 1.06L8 7.06l-.72.72a.75.75 0 11-1.06-1.06L6.94 6l-.72-.72a.75.75 0 010-1.06z"></path></svg>
        </button>
      </div>
    `;
    document.body.appendChild(miniPlayer);
    
    // Инициализация мини-плеера
    initMiniPlayer();
  }

  // Инициализация мини-плеера
  function initMiniPlayer() {
    const playPauseBtn = document.getElementById('tgmusic-mini-play-pause');
    const prevBtn = document.getElementById('tgmusic-mini-prev');
    const nextBtn = document.getElementById('tgmusic-mini-next');
    const volumeBtn = document.getElementById('tgmusic-mini-volume-btn');
    const volumeSlider = document.getElementById('tgmusic-mini-volume');
    const expandBtn = document.getElementById('tgmusic-mini-expand');
    const progressBar = document.getElementById('tgmusic-mini-progress');
    const progressContainer = document.querySelector('.tgmusic-mini-progress-container');

    if (playPauseBtn) {
      playPauseBtn.addEventListener('click', () => {
        if (youtubePlayer && isPlayerReady) {
          const pauseIcon = playPauseBtn.querySelector('#tgmusic-pause-icon, #tgmusic-mini-pause-icon');
        const isPlaying = pauseIcon && pauseIcon.style.display !== 'none';
          if (isPlaying) {
            controlYouTubePlayer('pauseVideo');
            updatePlayPauseButtons(false);
            stopProgressTracking();
          } else {
            controlYouTubePlayer('playVideo');
            updatePlayPauseButtons(true);
            startProgressTracking();
          }
        }
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        playPreviousTrack();
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        playNextTrack();
      });
    }

    if (volumeBtn && volumeSlider) {
      volumeSlider.addEventListener('input', (e) => {
        const volume = e.target.value;
        if (youtubePlayer && isPlayerReady) {
          controlYouTubePlayer('setVolume', volume);
        }
        // Обновление иконки громкости
        const volumeIcon = volumeBtn.querySelector('#tgmusic-volume-icon, #tgmusic-mini-volume-icon');
        if (volumeIcon) {
          if (volume === 0) {
            volumeIcon.innerHTML = '<path d="M13.86 5.47a.75.75 0 00-1.061 0l-1.47 1.47-1.47-1.47A.75.75 0 008 5.47L9.529 7 8 8.53a.75.75 0 101.06 1.06l1.47-1.47 1.47 1.47a.75.75 0 101.06-1.06L11.591 7l1.269-1.53a.75.75 0 000-1.06z"></path><path d="M10.116 1.5A.75.75 0 008.991.85l-4.28 2.517a.75.75 0 00-.375.65v7.5a.75.75 0 00.375.65l4.28 2.517a.75.75 0 001.125-.65v-9.1a.75.75 0 00-.375-.65L10.116 1.5z"></path>';
          } else if (volume < 50) {
            volumeIcon.innerHTML = '<path d="M9.741.85a.75.75 0 01.375.65v13a.75.75 0 01-1.125.65l-4.28-2.517a.75.75 0 00-.375-.65H2.75A1.75 1.75 0 011 10.75v-5.5A1.75 1.75 0 012.75 3.5h1.592a.75.75 0 00.375-.65L9.216.851a.75.75 0 01.525-.001zM5.765 4.987L9 7.071v1.858L5.765 11.013a.75.75 0 01-.515.21H2.75A.25.25 0 012.5 11v-5.5a.25.25 0 01.25-.25h2.5a.75.75 0 01.515.237z"></path>';
          } else {
            volumeIcon.innerHTML = '<path d="M9.741.85a.75.75 0 01.375.65v13a.75.75 0 01-1.125.65l-4.28-2.517a.75.75 0 00-.375-.65H2.75A1.75 1.75 0 011 10.75v-5.5A1.75 1.75 0 012.75 3.5h1.592a.75.75 0 00.375-.65L9.216.851a.75.75 0 01.525-.001zM5.765 4.987L9 7.071v1.858L5.765 11.013a.75.75 0 01-.515.21H2.75A.25.25 0 012.5 11v-5.5a.25.25 0 01.25-.25h2.5a.75.75 0 01.515.237z"></path><path d="M14.5 7.25a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53zm-1 2a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53zm-1 2a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53z"></path>';
          }
        }
      });

      volumeBtn.addEventListener('click', () => {
        if (volumeSlider.value > 0) {
          volumeSlider.value = 0;
          if (youtubePlayer && isPlayerReady) {
            controlYouTubePlayer('setVolume', 0);
          }
          const volumeIcon = volumeBtn.querySelector('#tgmusic-volume-icon, #tgmusic-mini-volume-icon');
          if (volumeIcon) {
            volumeIcon.innerHTML = '<path d="M13.86 5.47a.75.75 0 00-1.061 0l-1.47 1.47-1.47-1.47A.75.75 0 008 5.47L9.529 7 8 8.53a.75.75 0 101.06 1.06l1.47-1.47 1.47 1.47a.75.75 0 101.06-1.06L11.591 7l1.269-1.53a.75.75 0 000-1.06z"></path><path d="M10.116 1.5A.75.75 0 008.991.85l-4.28 2.517a.75.75 0 00-.375.65v7.5a.75.75 0 00.375.65l4.28 2.517a.75.75 0 001.125-.65v-9.1a.75.75 0 00-.375-.65L10.116 1.5z"></path>';
          }
        } else {
          volumeSlider.value = 100;
          if (youtubePlayer && isPlayerReady) {
            controlYouTubePlayer('setVolume', 100);
          }
          const volumeIcon = volumeBtn.querySelector('#tgmusic-volume-icon, #tgmusic-mini-volume-icon');
          if (volumeIcon) {
            volumeIcon.innerHTML = '<path d="M9.741.85a.75.75 0 01.375.65v13a.75.75 0 01-1.125.65l-4.28-2.517a.75.75 0 00-.375-.65H2.75A1.75 1.75 0 011 10.75v-5.5A1.75 1.75 0 012.75 3.5h1.592a.75.75 0 00.375-.65L9.216.851a.75.75 0 01.525-.001zM5.765 4.987L9 7.071v1.858L5.765 11.013a.75.75 0 01-.515.21H2.75A.25.25 0 012.5 11v-5.5a.25.25 0 01.25-.25h2.5a.75.75 0 01.515.237z"></path><path d="M14.5 7.25a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53zm-1 2a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53zm-1 2a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53z"></path>';
          }
        }
      });
    }

    if (expandBtn) {
      expandBtn.addEventListener('click', () => {
        showMusicTab();
      });
    }

    // Обработка клика на прогресс-баре мини-плеера
    if (progressContainer) {
      progressContainer.addEventListener('click', (e) => {
        seekToPosition(e, progressContainer);
      });
      
      // Поддержка перетаскивания
      let isDragging = false;
      progressContainer.addEventListener('mousedown', (e) => {
        isDragging = true;
        seekToPosition(e, progressContainer);
      });
      
      document.addEventListener('mousemove', (e) => {
        if (isDragging) {
          seekToPosition(e, progressContainer);
        }
      });
      
      document.addEventListener('mouseup', () => {
        isDragging = false;
      });
    }
  }

  // Создание плавающей кнопки (fallback)
  function createFloatingButton() {
    const floatButton = document.createElement('div');
    floatButton.id = 'tgmusic-float-button';
    floatButton.innerHTML = '🎵';
    floatButton.title = 'Музыка';
    floatButton.addEventListener('click', () => {
      showMusicTab();
    });
    document.body.appendChild(floatButton);
  }

  // Показать вкладку музыки
  function showMusicTab() {
    let container = document.getElementById('tgmusic-container');
    
    // Если контейнер не существует, создаем его
    if (!container) {
      container = document.createElement('div');
      container.id = 'tgmusic-container';
      container.style.display = 'none';
      document.body.appendChild(container);
      
      // Инициализируем контейнер
      initMusicTab(container);
    }

    // Показываем контейнер
    container.style.display = 'flex';
    container.style.zIndex = '99999';
  }

  // Скрыть вкладку музыки
  function hideMusicTab() {
    const container = document.getElementById('tgmusic-container');
    if (container) {
      container.style.display = 'none';
    }
    
    // Скрываем мини-плеер только если нет активного трека
    const miniPlayer = document.getElementById('tgmusic-mini-player');
    if (miniPlayer && !youtubePlayer) {
      miniPlayer.style.display = 'none';
      document.body.classList.remove('tgmusic-mini-active');
    }
  }

  // Определение темы Telegram
  function detectTelegramTheme(container) {
    const html = document.documentElement;
    const body = document.body;
    
    // Проверка темной темы Telegram
    const isDark = body.classList.contains('theme-dark') || 
                   html.classList.contains('theme-dark') ||
                   window.getComputedStyle(body).backgroundColor.includes('rgb(33, 33, 33)') ||
                   window.getComputedStyle(body).backgroundColor.includes('rgb(32, 32, 32)');
    
    if (isDark) {
      container.setAttribute('data-theme', 'dark');
    } else {
      container.setAttribute('data-theme', 'light');
    }
    
    // Отслеживание изменений темы
    const observer = new MutationObserver(() => {
      const isDarkNow = body.classList.contains('theme-dark') || 
                        html.classList.contains('theme-dark');
      container.setAttribute('data-theme', isDarkNow ? 'dark' : 'light');
    });
    
    observer.observe(body, {
      attributes: true,
      attributeFilter: ['class']
    });
    
    observer.observe(html, {
      attributes: true,
      attributeFilter: ['class']
    });
  }

  // Текущая активная вкладка
  let currentMusicView = 'library'; // 'library' или 'search'

  // Инициализация вкладки музыки
  function initMusicTab(container) {
    // Убеждаемся, что контейнер имеет правильные стили
    container.style.backgroundColor = getComputedStyle(document.body).backgroundColor || '#ffffff';
    
    container.innerHTML = `
      <div class="tgmusic-wrapper">
        <div class="tgmusic-header">
          <button class="tgmusic-back-btn" id="tgmusic-back-btn">← Назад</button>
          <h1 class="tgmusic-title">Музыка</h1>
        </div>
        <div class="tgmusic-navigation">
          <button class="tgmusic-nav-btn tgmusic-nav-btn-active" id="tgmusic-nav-library" data-view="library">
            <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor"><path d="M2.5 3.5a.5.5 0 010-1h11a.5.5 0 010 1h-11zm2-2a.5.5 0 010-1h7a.5.5 0 010 1h-7zM0 13a1.5 1.5 0 003 1 1.5 1.5 0 003-1 1.5 1.5 0 003 1 1.5 1.5 0 003-1 1.5 1.5 0 003 1 1.5 1.5 0 003-1V4.5A1.5 1.5 0 0014 3H1.5A1.5 1.5 0 000 4.5V13z"></path></svg>
            Моя музыка
          </button>
          <button class="tgmusic-nav-btn" id="tgmusic-nav-search" data-view="search">
            <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor"><path d="M11.742 10.344a6.5 6.5 0 10-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 001.415-1.414l-3.85-3.85a1.007 1.007 0 00-.115-.1zM12 6.5a5.5 5.5 0 11-11 0 5.5 5.5 0 0111 0z"></path></svg>
            Поиск
          </button>
        </div>
        <div id="tgmusic-library-view" class="tgmusic-view">
          <div class="tgmusic-library-header">
            <h2>Моя музыка</h2>
            <div class="tgmusic-library-empty" id="tgmusic-library-empty">
              <svg width="64" height="64" viewBox="0 0 16 16" fill="currentColor" opacity="0.5"><path d="M2.5 3.5a.5.5 0 010-1h11a.5.5 0 010 1h-11zm2-2a.5.5 0 010-1h7a.5.5 0 010 1h-7zM0 13a1.5 1.5 0 003 1 1.5 1.5 0 003-1 1.5 1.5 0 003 1 1.5 1.5 0 003-1 1.5 1.5 0 003 1 1.5 1.5 0 003-1V4.5A1.5 1.5 0 0014 3H1.5A1.5 1.5 0 000 4.5V13z"></path></svg>
              <p>Ваша музыка появится здесь</p>
              <p class="tgmusic-library-empty-hint">Нажмите на ❤️ рядом с треком, чтобы добавить его в избранное</p>
            </div>
          </div>
          <div id="tgmusic-library-results" class="tgmusic-results"></div>
        </div>
        <div id="tgmusic-search-view" class="tgmusic-view" style="display: none;">
          <div class="tgmusic-search-container">
            <div class="tgmusic-search-input-container">
              <input 
                type="text" 
                id="tgmusic-search-input" 
                class="tgmusic-search-input" 
                placeholder="Поиск музыки во всех источниках..."
              />
              <button id="tgmusic-search-btn" class="tgmusic-search-btn">
                <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor"><path d="M11.742 10.344a6.5 6.5 0 10-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 001.415-1.414l-3.85-3.85a1.007 1.007 0 00-.115-.1zM12 6.5a5.5 5.5 0 11-11 0 5.5 5.5 0 0111 0z"></path></svg>
                Поиск
              </button>
            </div>
          </div>
          <div id="tgmusic-results" class="tgmusic-results"></div>
        </div>
        <div id="tgmusic-player" class="tgmusic-player" style="display: none;">
          <div class="tgmusic-player-info">
            <img id="tgmusic-player-thumbnail" class="tgmusic-player-thumbnail" src="" alt="">
            <div class="tgmusic-player-details">
              <div id="tgmusic-player-title" class="tgmusic-player-title"></div>
              <div id="tgmusic-player-artist" class="tgmusic-player-artist"></div>
            </div>
          </div>
          <div class="tgmusic-player-main">
            <div class="tgmusic-player-controls-main">
              <button id="tgmusic-prev" class="tgmusic-control-btn" title="Предыдущий">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M13 2.5L5 7.119V3H3v10h2V8.881l8 4.619z"></path></svg>
              </button>
              <button id="tgmusic-play-pause" class="tgmusic-control-btn tgmusic-control-btn-main" title="Воспроизвести/Пауза">
                <svg id="tgmusic-play-icon" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M3 1.713a.7.7 0 011.05-.607l10.89 6.288a.7.7 0 010 1.212L4.05 14.894A.7.7 0 013 14.288V1.713z"></path></svg>
                <svg id="tgmusic-pause-icon" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" style="display: none;"><path d="M2.7 1a.7.7 0 00-.7.7v12.6a.7.7 0 00.7.7h2.6a.7.7 0 00.7-.7V1.7a.7.7 0 00-.7-.7H2.7zm8 0a.7.7 0 00-.7.7v12.6a.7.7 0 00.7.7h2.6a.7.7 0 00.7-.7V1.7a.7.7 0 00-.7-.7h-2.6z"></path></svg>
              </button>
              <button id="tgmusic-next" class="tgmusic-control-btn" title="Следующий">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M11 3v4.119L3 2.5v11l8-4.619V13h2V3z"></path></svg>
              </button>
            </div>
            <div class="tgmusic-player-progress-container">
              <div class="tgmusic-player-progress-bar">
                <div id="tgmusic-player-progress" class="tgmusic-player-progress"></div>
              </div>
              <div class="tgmusic-player-time">
                <span id="tgmusic-player-current-time">0:00</span> / <span id="tgmusic-player-total-time">0:00</span>
              </div>
            </div>
            <div class="tgmusic-player-volume">
              <button id="tgmusic-volume-btn" class="tgmusic-control-btn" title="Громкость">
              <svg id="tgmusic-volume-icon" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M9.741.85a.75.75 0 01.375.65v13a.75.75 0 01-1.125.65l-4.28-2.517a.75.75 0 00-.375-.65H2.75A1.75 1.75 0 011 10.75v-5.5A1.75 1.75 0 012.75 3.5h1.592a.75.75 0 00.375-.65L9.216.851a.75.75 0 01.525-.001zM5.765 4.987L9 7.071v1.858L5.765 11.013a.75.75 0 01-.515.21H2.75A.25.25 0 012.5 11v-5.5a.25.25 0 01.25-.25h2.5a.75.75 0 01.515.237z"></path></svg>
            </button>
              <input type="range" id="tgmusic-volume" class="tgmusic-volume-slider" min="0" max="100" value="100">
            </div>
          </div>
          <div id="tgmusic-player-container" class="tgmusic-player-container">
            <div id="tgmusic-youtube-iframe"></div>
          </div>
        </div>
      </div>
    `;

    // Глобальная функция для скрытия
    window.tgmusicHide = hideMusicTab;

    // Кнопка назад
    const backBtn = document.getElementById('tgmusic-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', hideMusicTab);
    }

    // Навигация между вкладками
    const navLibrary = document.getElementById('tgmusic-nav-library');
    const navSearch = document.getElementById('tgmusic-nav-search');
    const libraryView = document.getElementById('tgmusic-library-view');
    const searchView = document.getElementById('tgmusic-search-view');

    navLibrary.addEventListener('click', () => {
      switchMusicView('library');
    });

    navSearch.addEventListener('click', () => {
      switchMusicView('search');
    });

    // Инициализация поиска
    const searchInput = document.getElementById('tgmusic-search-input');
    const searchBtn = document.getElementById('tgmusic-search-btn');

    searchBtn.addEventListener('click', () => performSearch('all'));
    searchInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        performSearch('all');
      }
    });

    // Инициализация плеера
    initPlayer();
    
    // Загружаем библиотеку при открытии и устанавливаем вид по умолчанию
    currentMusicView = 'library';
    switchMusicView('library');
    
    // Определение и отслеживание темы после создания контента
    detectTelegramTheme(container);
  }

  // Переключение между вкладками
  function switchMusicView(view) {
    currentMusicView = view;
    
    const navLibrary = document.getElementById('tgmusic-nav-library');
    const navSearch = document.getElementById('tgmusic-nav-search');
    const libraryView = document.getElementById('tgmusic-library-view');
    const searchView = document.getElementById('tgmusic-search-view');

    if (view === 'library') {
      navLibrary.classList.add('tgmusic-nav-btn-active');
      navSearch.classList.remove('tgmusic-nav-btn-active');
      libraryView.style.display = 'block';
      searchView.style.display = 'none';
      loadMyMusic();
    } else {
      navLibrary.classList.remove('tgmusic-nav-btn-active');
      navSearch.classList.add('tgmusic-nav-btn-active');
      libraryView.style.display = 'none';
      searchView.style.display = 'block';
    }
  }

  // Загрузка "Моей музыки"
  async function loadMyMusic() {
    try {
      const result = await chrome.storage.local.get(['myMusic']);
      const myMusic = result.myMusic || [];
      
      const libraryResults = document.getElementById('tgmusic-library-results');
      const libraryEmpty = document.getElementById('tgmusic-library-empty');
      
      if (!libraryResults) return;
      
      if (myMusic.length === 0) {
        libraryResults.innerHTML = '';
        if (libraryEmpty) {
          libraryEmpty.style.display = 'flex';
        }
      } else {
        if (libraryEmpty) {
          libraryEmpty.style.display = 'none';
        }
        displayResults(myMusic, libraryResults, true);
      }
    } catch (error) {
      console.error('Error loading my music:', error);
    }
  }

  // Добавление трека в "Мою музыку"
  async function addToMyMusic(track) {
    try {
      const result = await chrome.storage.local.get(['myMusic']);
      const myMusic = result.myMusic || [];
      
      // Проверяем, не добавлен ли уже этот трек
      const exists = myMusic.some(t => t.id === track.id && t.source === track.source);
      if (exists) {
        return false;
      }
      
      myMusic.push(track);
      await chrome.storage.local.set({ myMusic });
      
      // Обновляем отображение, если открыта вкладка "Моя музыка"
      if (currentMusicView === 'library') {
        loadMyMusic();
      }
      
      return true;
    } catch (error) {
      console.error('Error adding to my music:', error);
      return false;
    }
  }

  // Удаление трека из "Моей музыки"
  async function removeFromMyMusic(trackId, source) {
    try {
      const result = await chrome.storage.local.get(['myMusic']);
      const myMusic = result.myMusic || [];
      
      const filtered = myMusic.filter(t => !(t.id === trackId && t.source === source));
      await chrome.storage.local.set({ myMusic: filtered });
      
      // Обновляем отображение, если открыта вкладка "Моя музыка"
      if (currentMusicView === 'library') {
        loadMyMusic();
      }
      
      return true;
    } catch (error) {
      console.error('Error removing from my music:', error);
      return false;
    }
  }

  // Проверка, находится ли трек в "Моей музыке"
  async function isInMyMusic(trackId, source) {
    try {
      const result = await chrome.storage.local.get(['myMusic']);
      const myMusic = result.myMusic || [];
      return myMusic.some(t => t.id === trackId && t.source === source);
    } catch (error) {
      console.error('Error checking my music:', error);
      return false;
    }
  }

  // Выполнение поиска с защитой от flood wait
  let lastSearchTime = 0;
  const MIN_SEARCH_INTERVAL = 2500; // Минимум 2.5 секунды между запросами для защиты от FLOOD_WAIT

  async function performSearch(source = 'all') {
    const query = document.getElementById('tgmusic-search-input').value.trim();
    if (!query) return;

    // Защита от частых запросов
    const now = Date.now();
    const timeSinceLastSearch = now - lastSearchTime;
    if (timeSinceLastSearch < MIN_SEARCH_INTERVAL) {
      const waitTime = MIN_SEARCH_INTERVAL - timeSinceLastSearch;
      const resultsContainer = document.getElementById('tgmusic-results');
      if (resultsContainer) {
        resultsContainer.innerHTML = `<div class="tgmusic-loading">Подождите ${Math.ceil(waitTime/1000)} секунд...</div>`;
      }
      return;
    }
    lastSearchTime = now;

    const resultsContainer = document.getElementById('tgmusic-results');
    if (!resultsContainer) return;

    const sourceNames = {
      'all': 'Всех источников',
      'youtube': 'YouTube',
      'soundcloud': 'SoundCloud',
      'spotify': 'Spotify',
      'bandcamp': 'Bandcamp'
    };

    resultsContainer.innerHTML = `<div class="tgmusic-loading">Поиск в ${sourceNames[source] || 'источниках'}...</div>`;

    try {
      // Таймаут для запроса
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Таймаут поиска')), 20000)
      );

      const searchPromise = chrome.runtime.sendMessage({
        action: 'searchMusic',
        query: query,
        source: source
      });

      const response = await Promise.race([searchPromise, timeoutPromise]);

      if (response && response.success) {
        const resultsContainer = document.getElementById('tgmusic-results');
        await displayResults(response.results || [], resultsContainer, false);
      } else {
        const errorMsg = response?.error || 'Неизвестная ошибка';
        resultsContainer.innerHTML = `<div class="tgmusic-error">Ошибка: ${errorMsg}<br><small>Попробуйте подождать несколько секунд и повторить поиск</small></div>`;
      }
    } catch (error) {
      console.error('Search error:', error);
      if (error.message === 'Таймаут поиска') {
        resultsContainer.innerHTML = '<div class="tgmusic-error">Поиск занял слишком много времени. Попробуйте другой запрос или подождите.</div>';
      } else {
        resultsContainer.innerHTML = '<div class="tgmusic-error">Ошибка при поиске. Попробуйте позже или используйте более простой запрос.</div>';
      }
    }
  }

  // Отображение результатов поиска
  async function displayResults(tracks, container = null, isLibrary = false) {
    const resultsContainer = container || document.getElementById('tgmusic-results');
    
    if (!resultsContainer) return;
    
    if (!tracks || tracks.length === 0) {
      resultsContainer.innerHTML = '<div class="tgmusic-empty">Ничего не найдено</div>';
      return;
    }

    const sourceIcons = {
      'youtube': '▶️',
      'soundcloud': '🎵',
      'spotify': '🎧',
      'bandcamp': '💿',
      'twitter': '🐦'
    };

    // Проверяем, какие треки в избранном (только для поиска, не для библиотеки)
    const favoriteChecks = isLibrary ? {} : await Promise.all(
      tracks.map(track => isInMyMusic(track.id, track.source || 'youtube'))
    );

    resultsContainer.innerHTML = tracks.map((track, index) => {
      const source = track.source || 'youtube';
      const icon = sourceIcons[source] || '🎵';
      const isFavorite = isLibrary || favoriteChecks[index];
      
      return `
      <div class="tgmusic-track" data-id="${escapeHtml(track.id)}" data-title="${escapeHtml(track.title)}" data-artist="${escapeHtml(track.artist || 'Unknown')}" data-thumbnail="${escapeHtml(track.thumbnail || '')}" data-source="${escapeHtml(source)}">
        <img class="tgmusic-track-thumbnail" src="${escapeHtml(track.thumbnail || '')}" alt="${escapeHtml(track.title)}" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'64\' height=\'64\'%3E%3Crect fill=\'%23ddd\' width=\'64\' height=\'64\'/%3E%3Ctext x=\'50%25\' y=\'50%25\' text-anchor=\'middle\' dy=\'.3em\' fill=\'%23999\'%3E${icon}%3C/text%3E%3C/svg%3E'">
        <div class="tgmusic-track-info">
          <div class="tgmusic-track-title">${escapeHtml(track.title)}</div>
          <div class="tgmusic-track-artist">
            ${escapeHtml(track.artist || 'Unknown Artist')}
            <span class="tgmusic-track-source">${icon}</span>
          </div>
        </div>
        <div class="tgmusic-track-actions">
          ${!isLibrary ? `
          <button class="tgmusic-track-favorite-btn ${isFavorite ? 'tgmusic-favorite-active' : ''}" data-track-id="${escapeHtml(track.id)}" data-track-source="${escapeHtml(source)}" title="${isFavorite ? 'Удалить из избранного' : 'Добавить в избранное'}">
            <svg class="tgmusic-favorite-icon" width="20" height="20" viewBox="0 0 16 16" fill="${isFavorite ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.5">
              <path d="M8 1.314C12.438-3.248 23.534 4.735 8 15-7.534 4.736 3.562-3.248 8 1.314z"/>
            </svg>
          </button>
          ` : `
          <button class="tgmusic-track-remove-btn" data-track-id="${escapeHtml(track.id)}" data-track-source="${escapeHtml(source)}" title="Удалить из избранного">
            <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor">
              <path d="M2.146 2.854a.5.5 0 11.708-.708L8 7.293l5.146-5.147a.5.5 0 01.708.708L8.707 8l5.147 5.146a.5.5 0 01-.708.708L8 8.707l-5.146 5.147a.5.5 0 01-.708-.708L7.293 8 2.146 2.854z"/>
            </svg>
          </button>
          `}
          <button class="tgmusic-track-play-btn">
            <svg class="tgmusic-play-icon" width="20" height="20" viewBox="0 0 16 16" fill="currentColor"><path d="M3 1.713a.7.7 0 011.05-.607l10.89 6.288a.7.7 0 010 1.212L4.05 14.894A.7.7 0 013 14.288V1.713z"></path></svg>
          </button>
        </div>
      </div>
    `;
    }).join('');

    // Сохранение списка треков для навигации
    currentTrackList = tracks;
    
    // Добавление обработчиков для треков
    resultsContainer.querySelectorAll('.tgmusic-track').forEach((trackEl, index) => {
      // Удаляем класс активного трека у всех
      trackEl.classList.remove('tgmusic-track-active');
      
      // Обработчик клика на трек
      trackEl.addEventListener('click', (e) => {
        if (!e.target.closest('.tgmusic-track-actions')) {
          currentTrackIndex = index;
          playTrack(trackEl);
        }
      });
      
      // Обработчик кнопки воспроизведения
      trackEl.querySelector('.tgmusic-track-play-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        currentTrackIndex = index;
        playTrack(trackEl);
      });
      
      // Обработчик кнопки избранного
      const favoriteBtn = trackEl.querySelector('.tgmusic-track-favorite-btn');
      if (favoriteBtn) {
        favoriteBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const trackId = favoriteBtn.dataset.trackId;
          const trackSource = favoriteBtn.dataset.trackSource;
          const isFavorite = favoriteBtn.classList.contains('tgmusic-favorite-active');
          const svg = favoriteBtn.querySelector('.tgmusic-favorite-icon');
          
          if (isFavorite) {
            // Удаляем из избранного
            await removeFromMyMusic(trackId, trackSource);
            favoriteBtn.classList.remove('tgmusic-favorite-active');
            if (svg) {
              svg.setAttribute('fill', 'none');
            }
            favoriteBtn.title = 'Добавить в избранное';
          } else {
            // Добавляем в избранное
            const track = tracks[index];
            const added = await addToMyMusic(track);
            if (added) {
              favoriteBtn.classList.add('tgmusic-favorite-active');
              if (svg) {
                svg.setAttribute('fill', 'currentColor');
              }
              favoriteBtn.title = 'Удалить из избранного';
            }
          }
        });
      }
      
      // Обработчик кнопки удаления (для библиотеки)
      const removeBtn = trackEl.querySelector('.tgmusic-track-remove-btn');
      if (removeBtn) {
        removeBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const trackId = removeBtn.dataset.trackId;
          const trackSource = removeBtn.dataset.trackSource;
          await removeFromMyMusic(trackId, trackSource);
        });
      }
    });
  }

  // Воспроизведение трека
  let currentTrack = null;
  let currentTrackList = [];
  let currentTrackIndex = -1;
  let youtubePlayer = null;
  let isPlayerReady = false;
  let progressInterval = null;

  async function playTrack(trackEl) {
    const trackId = trackEl.dataset.id;
    const title = trackEl.dataset.title;
    const artist = trackEl.dataset.artist;
    const thumbnail = trackEl.dataset.thumbnail;
    const source = trackEl.dataset.source || 'youtube';

    // Останавливаем предыдущий трек и отслеживание
    stopProgressTracking();
    if (youtubePlayer && isPlayerReady) {
      try {
        controlYouTubePlayer('pauseVideo');
      } catch (e) {
        // Игнорируем ошибки
      }
    }

    currentTrack = { id: trackId, title, artist, thumbnail, source };
    
    // Выделяем активный трек
    document.querySelectorAll('.tgmusic-track').forEach(track => {
      track.classList.remove('tgmusic-track-active');
    });
    trackEl.classList.add('tgmusic-track-active');
    
    // Полностью сбрасываем данные трека перед загрузкой нового
    youtubeTrackData = {
      currentTime: 0,
      duration: 0,
      lastUpdate: 0
    };
    
    // Сбрасываем флаг готовности для нового трека
    isPlayerReady = false;
    
    // Обновляем отображение времени сразу на 0:00
    const playerCurrentTime = document.getElementById('tgmusic-player-current-time');
    const playerTotalTime = document.getElementById('tgmusic-player-total-time');
    const miniCurrentTime = document.getElementById('tgmusic-mini-current-time');
    const miniTotalTime = document.getElementById('tgmusic-mini-total-time');
    
    if (playerCurrentTime) playerCurrentTime.textContent = '0:00';
    if (playerTotalTime) playerTotalTime.textContent = '0:00';
    if (miniCurrentTime) miniCurrentTime.textContent = '0:00';
    if (miniTotalTime) miniTotalTime.textContent = '0:00';
    
    // Сбрасываем прогресс-бар
    const playerProgress = document.getElementById('tgmusic-player-progress');
    const miniProgress = document.getElementById('tgmusic-mini-progress');
    if (playerProgress) playerProgress.style.width = '0%';
    if (miniProgress) miniProgress.style.width = '0%';

    // Обновление основного плеера
    const player = document.getElementById('tgmusic-player');
    const playerTitle = document.getElementById('tgmusic-player-title');
    const playerArtist = document.getElementById('tgmusic-player-artist');
    const playerThumbnail = document.getElementById('tgmusic-player-thumbnail');

    playerTitle.textContent = title;
    playerArtist.textContent = artist;
    playerThumbnail.src = thumbnail;
    player.style.display = 'flex';

    // Обновление мини-плеера
    const miniPlayer = document.getElementById('tgmusic-mini-player');
    const miniTitle = document.getElementById('tgmusic-mini-title');
    const miniArtist = document.getElementById('tgmusic-mini-artist');
    const miniThumbnail = document.getElementById('tgmusic-mini-thumbnail');

    if (miniPlayer && miniTitle && miniArtist && miniThumbnail) {
      miniTitle.textContent = title;
      miniArtist.textContent = artist;
      miniThumbnail.src = thumbnail;
      miniPlayer.style.display = 'flex';
      document.body.classList.add('tgmusic-mini-active');
    }

    // Инициализация плеера в зависимости от источника
    if (source === 'soundcloud') {
      initSoundCloudPlayer(trackId);
    } else if (source === 'spotify') {
      initSpotifyPlayer(trackId);
    } else if (source === 'bandcamp') {
      initBandcampPlayer(trackId);
    } else {
      // YouTube (по умолчанию)
      // Инициализация или обновление YouTube плеера
      if (youtubePlayer && isPlayerReady) {
      // Обновляем src iframe для нового видео
      const iframe = document.getElementById('tgmusic-youtube-iframe-element');
      if (iframe && iframe.contentWindow) {
        // Данные уже сброшены в playTrack, но убеждаемся
        youtubeTrackData = {
          currentTime: 0,
          duration: 0,
          lastUpdate: 0
        };
        
        const origin = encodeURIComponent(window.location.origin);
        const newSrc = `https://www.youtube.com/embed/${trackId}?autoplay=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1&playsinline=1&enablejsapi=1&origin=${origin}&widget_referrer=${origin}`;
        
        // Если src не изменился, принудительно перезагружаем
        if (iframe.src === newSrc) {
          iframe.src = '';
          setTimeout(() => {
            iframe.src = newSrc;
          }, 100);
        } else {
          iframe.src = newSrc;
        }
        
        isPlayerReady = false;
        
        iframe.onload = () => {
          setTimeout(() => {
            isPlayerReady = true;
            updatePlayPauseButtons(true);
            
            // Сбрасываем данные еще раз после загрузки
            youtubeTrackData = {
              currentTime: 0,
              duration: 0,
              lastUpdate: 0
            };
            
            // Обновляем отображение
            updateProgress(0, 0);
            
            // Запрашиваем длительность после загрузки (несколько попыток)
            let attempts = 0;
            const tryGetDuration = () => {
              attempts++;
              requestYouTubeData('getDuration').then(duration => {
                if (duration && duration > 0) {
                  youtubeTrackData.duration = duration;
                  youtubeTrackData.currentTime = 0;
                  updateProgress(0, duration);
                } else if (attempts < 8) {
                  setTimeout(tryGetDuration, 500);
                } else {
                  // Если не удалось получить длительность, показываем 0:00
                  updateProgress(0, 0);
                }
              });
            };
            setTimeout(tryGetDuration, 1500);
            
            startProgressTracking();
          }, 1000);
        };
        } else {
          // Если iframe не найден, создаем новый
          initYouTubePlayer(trackId);
        }
      } else {
        initYouTubePlayer(trackId);
      }
    }
  }

  // Инициализация SoundCloud плеера
  function initSoundCloudPlayer(trackUrl) {
    const iframeContainer = document.getElementById('tgmusic-youtube-iframe');
    if (!iframeContainer) {
      const container = document.createElement('div');
      container.id = 'tgmusic-youtube-iframe';
      container.className = 'tgmusic-player-container';
      const player = document.getElementById('tgmusic-player');
      if (player) {
        player.appendChild(container);
      }
      return initSoundCloudPlayer(trackUrl);
    }

    iframeContainer.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.id = 'tgmusic-soundcloud-iframe';
    iframe.src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(trackUrl)}&color=%23ff5500&auto_play=true&hide_related=false&show_comments=true&show_user=true&show_reposts=false&show_teaser=true`;
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.border = 'none';
    iframe.style.position = 'absolute';
    iframe.style.visibility = 'hidden';
    iframe.allow = 'autoplay';

    iframeContainer.appendChild(iframe);
    youtubePlayer = iframe;
    
    setTimeout(() => {
      isPlayerReady = true;
      updatePlayPauseButtons(true);
    }, 1000);
  }

  // Инициализация Spotify плеера
  function initSpotifyPlayer(trackUrlOrId) {
    // Spotify требует авторизацию для встраивания
    // Если это полный URL, используем его, иначе создаем URL
    let spotifyUrl = trackUrlOrId;
    if (trackUrlOrId.startsWith('spotify:track:')) {
      const trackId = trackUrlOrId.replace('spotify:track:', '');
      spotifyUrl = `https://open.spotify.com/track/${trackId}`;
    }
    
    // Открываем в новой вкладке, так как Spotify требует авторизацию для embed
    window.open(spotifyUrl, '_blank');
    updatePlayPauseButtons(false);
    
    // Показываем сообщение пользователю
    const player = document.getElementById('tgmusic-player');
    if (player) {
      const message = document.createElement('div');
      message.className = 'tgmusic-spotify-message';
      message.textContent = 'Spotify трек открыт в новой вкладке';
      message.style.cssText = 'position: absolute; top: 10px; left: 50%; transform: translateX(-50%); background: var(--tg-color-primary); color: white; padding: 8px 16px; border-radius: 8px; z-index: 100000;';
      player.appendChild(message);
      setTimeout(() => message.remove(), 3000);
    }
  }

  // Инициализация Bandcamp плеера
  function initBandcampPlayer(trackUrl) {
    const iframeContainer = document.getElementById('tgmusic-youtube-iframe');
    if (!iframeContainer) {
      const container = document.createElement('div');
      container.id = 'tgmusic-youtube-iframe';
      container.className = 'tgmusic-player-container';
      const player = document.getElementById('tgmusic-player');
      if (player) {
        player.appendChild(container);
      }
      return initBandcampPlayer(trackUrl);
    }

    // Bandcamp использует iframe для встраивания
    iframeContainer.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.id = 'tgmusic-bandcamp-iframe';
    iframe.src = trackUrl + '?size=large&bgcol=ffffff&linkcol=0687f5';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.border = 'none';
    iframe.style.position = 'absolute';
    iframe.style.visibility = 'hidden';
    iframe.allow = 'autoplay';

    iframeContainer.appendChild(iframe);
    youtubePlayer = iframe;
    
    setTimeout(() => {
      isPlayerReady = true;
      updatePlayPauseButtons(true);
    }, 1000);
  }

  // Инициализация YouTube плеера через прямой iframe (без API из-за CSP)
  function initYouTubePlayer(videoId) {
    const iframeContainer = document.getElementById('tgmusic-youtube-iframe');
    if (!iframeContainer) {
      console.error('YouTube iframe container not found');
      // Создаем контейнер если его нет
      const container = document.createElement('div');
      container.id = 'tgmusic-youtube-iframe';
      container.className = 'tgmusic-player-container';
      const player = document.getElementById('tgmusic-player');
      if (player) {
        player.appendChild(container);
      } else {
        document.body.appendChild(container);
      }
      return initYouTubePlayer(videoId); // Повторная попытка
    }

    // Очищаем контейнер
    iframeContainer.innerHTML = '';

    // Создаем iframe напрямую
    const iframe = document.createElement('iframe');
    iframe.id = 'tgmusic-youtube-iframe-element';
    const origin = encodeURIComponent(window.location.origin);
    iframe.src = `https://www.youtube.com/embed/${videoId}?autoplay=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1&playsinline=1&enablejsapi=1&origin=${origin}&widget_referrer=${origin}`;
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.border = 'none';
    iframe.style.position = 'absolute';
    iframe.style.visibility = 'hidden';
    iframe.style.opacity = '0';
    iframe.allow = 'autoplay; encrypted-media; fullscreen';
    iframe.allowFullscreen = false;
    iframe.setAttribute('allowfullscreen', 'false');

    iframeContainer.appendChild(iframe);
    youtubePlayer = iframe;

    // Отслеживание состояния через postMessage (только один раз)
    if (!window.tgmusicMessageListenerAdded) {
      window.addEventListener('message', handleYouTubeMessage);
      window.addEventListener('message', handleYouTubeProgressMessage);
      window.tgmusicMessageListenerAdded = true;
    }
    
    // Данные уже сброшены в playTrack
    // Убеждаемся, что данные сброшены
    youtubeTrackData = {
      currentTime: 0,
      duration: 0,
      lastUpdate: 0
    };
    
    isPlayerReady = false;

    // Устанавливаем флаг готовности после загрузки iframe
    let loadTimeout;
    iframe.onload = () => {
      clearTimeout(loadTimeout);
      setTimeout(() => {
        isPlayerReady = true;
        // Отправляем команду для начала прослушивания событий
        if (iframe.contentWindow) {
          try {
            iframe.contentWindow.postMessage(JSON.stringify({
              event: 'listening',
              id: Date.now(),
              channel: 'widget'
            }), 'https://www.youtube.com');
          } catch (e) {
            console.error('Error sending message to YouTube iframe:', e);
          }
        }
        updatePlayPauseButtons(true);
        
        // Сбрасываем данные перед запросом
        youtubeTrackData = {
          currentTime: 0,
          duration: 0,
          lastUpdate: 0
        };
        
        // Обновляем отображение
        updateProgress(0, 0);
        
        // Запрашиваем длительность после загрузки (несколько попыток)
        let attempts = 0;
        const tryGetDuration = () => {
          attempts++;
          requestYouTubeData('getDuration').then(duration => {
            if (duration && duration > 0) {
              youtubeTrackData.duration = duration;
              youtubeTrackData.currentTime = 0;
              updateProgress(0, duration);
            } else if (attempts < 8) {
              setTimeout(tryGetDuration, 500);
            } else {
              // Если не удалось получить длительность, показываем 0:00
              updateProgress(0, 0);
            }
          });
        };
        setTimeout(tryGetDuration, 1500);
        
        startProgressTracking();
      }, 1000);
    };

    // Таймаут для загрузки
    loadTimeout = setTimeout(() => {
      if (!isPlayerReady) {
        console.warn('YouTube iframe loading timeout');
        isPlayerReady = true; // Все равно считаем готовым
        updatePlayPauseButtons(true);
        startProgressTracking();
      }
    }, 5000);
  }

  // Обработка сообщений от YouTube iframe
  function handleYouTubeMessage(event) {
    // Проверяем, что сообщение от YouTube
    if (event.origin !== 'https://www.youtube.com') {
      return;
    }

    try {
      const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      
      // Обновление данных о времени
      handleYouTubeProgressMessage(event);
      
      if (data.event === 'onStateChange') {
        // Состояния: -1 (unstarted), 0 (ended), 1 (playing), 2 (paused), 3 (buffering), 5 (cued)
        if (data.info === 1) { // Playing
          updatePlayPauseButtons(true);
          startProgressTracking();
        } else if (data.info === 2) { // Paused
          updatePlayPauseButtons(false);
          stopProgressTracking();
        } else if (data.info === 0) { // Ended
          updatePlayPauseButtons(false);
          stopProgressTracking();
          // Автоматически воспроизводим следующий трек
          playNextTrack();
        }
      }
    } catch (e) {
      // Игнорируем ошибки парсинга
    }
  }

  // Управление YouTube iframe через postMessage
  function controlYouTubePlayer(command, value) {
    if (!youtubePlayer || !isPlayerReady) {
      return;
    }

    const iframe = youtubePlayer;
    if (!iframe.contentWindow) {
      return;
    }

    try {
      const message = {
        event: 'command',
        func: command
      };
      
      if (value !== undefined) {
        message.args = [value];
      }

      iframe.contentWindow.postMessage(JSON.stringify(message), 'https://www.youtube.com');
      
      // Обновляем локальные данные при перемотке
      if (command === 'seekTo' && value !== undefined) {
        youtubeTrackData.currentTime = value;
      }
    } catch (e) {
      console.error('Error sending command to YouTube:', e);
    }
  }


  // Инициализация плеера
  function initPlayer() {
    const playPauseBtn = document.getElementById('tgmusic-play-pause');
    const prevBtn = document.getElementById('tgmusic-prev');
    const nextBtn = document.getElementById('tgmusic-next');
    const volumeBtn = document.getElementById('tgmusic-volume-btn');
    const volumeSlider = document.getElementById('tgmusic-volume');
    const progressContainer = document.querySelector('.tgmusic-player-progress-container');
    const progressBar = document.getElementById('tgmusic-player-progress');

    if (playPauseBtn) {
      playPauseBtn.addEventListener('click', () => {
        if (youtubePlayer && isPlayerReady) {
          const pauseIcon = playPauseBtn.querySelector('#tgmusic-pause-icon, #tgmusic-mini-pause-icon');
        const isPlaying = pauseIcon && pauseIcon.style.display !== 'none';
          if (isPlaying) {
            controlYouTubePlayer('pauseVideo');
            updatePlayPauseButtons(false);
            stopProgressTracking();
          } else {
            controlYouTubePlayer('playVideo');
            updatePlayPauseButtons(true);
            startProgressTracking();
          }
        }
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        playPreviousTrack();
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        playNextTrack();
      });
    }

    if (volumeBtn && volumeSlider) {
      volumeSlider.addEventListener('input', (e) => {
        const volume = e.target.value;
        if (youtubePlayer && isPlayerReady) {
          controlYouTubePlayer('setVolume', volume);
        }
        // Обновление иконки громкости
        const volumeIcon = volumeBtn.querySelector('#tgmusic-volume-icon, #tgmusic-mini-volume-icon');
        if (volumeIcon) {
          if (volume === 0) {
            volumeIcon.innerHTML = '<path d="M13.86 5.47a.75.75 0 00-1.061 0l-1.47 1.47-1.47-1.47A.75.75 0 008 5.47L9.529 7 8 8.53a.75.75 0 101.06 1.06l1.47-1.47 1.47 1.47a.75.75 0 101.06-1.06L11.591 7l1.269-1.53a.75.75 0 000-1.06z"></path><path d="M10.116 1.5A.75.75 0 008.991.85l-4.28 2.517a.75.75 0 00-.375.65v7.5a.75.75 0 00.375.65l4.28 2.517a.75.75 0 001.125-.65v-9.1a.75.75 0 00-.375-.65L10.116 1.5z"></path>';
          } else if (volume < 50) {
            volumeIcon.innerHTML = '<path d="M9.741.85a.75.75 0 01.375.65v13a.75.75 0 01-1.125.65l-4.28-2.517a.75.75 0 00-.375-.65H2.75A1.75 1.75 0 011 10.75v-5.5A1.75 1.75 0 012.75 3.5h1.592a.75.75 0 00.375-.65L9.216.851a.75.75 0 01.525-.001zM5.765 4.987L9 7.071v1.858L5.765 11.013a.75.75 0 01-.515.21H2.75A.25.25 0 012.5 11v-5.5a.25.25 0 01.25-.25h2.5a.75.75 0 01.515.237z"></path>';
          } else {
            volumeIcon.innerHTML = '<path d="M9.741.85a.75.75 0 01.375.65v13a.75.75 0 01-1.125.65l-4.28-2.517a.75.75 0 00-.375-.65H2.75A1.75 1.75 0 011 10.75v-5.5A1.75 1.75 0 012.75 3.5h1.592a.75.75 0 00.375-.65L9.216.851a.75.75 0 01.525-.001zM5.765 4.987L9 7.071v1.858L5.765 11.013a.75.75 0 01-.515.21H2.75A.25.25 0 012.5 11v-5.5a.25.25 0 01.25-.25h2.5a.75.75 0 01.515.237z"></path><path d="M14.5 7.25a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53zm-1 2a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53zm-1 2a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53z"></path>';
          }
        }
      });

      volumeBtn.addEventListener('click', () => {
        if (volumeSlider.value > 0) {
          volumeSlider.value = 0;
          if (youtubePlayer && isPlayerReady) {
            controlYouTubePlayer('setVolume', 0);
          }
          const volumeIcon = volumeBtn.querySelector('#tgmusic-volume-icon, #tgmusic-mini-volume-icon');
          if (volumeIcon) {
            volumeIcon.innerHTML = '<path d="M13.86 5.47a.75.75 0 00-1.061 0l-1.47 1.47-1.47-1.47A.75.75 0 008 5.47L9.529 7 8 8.53a.75.75 0 101.06 1.06l1.47-1.47 1.47 1.47a.75.75 0 101.06-1.06L11.591 7l1.269-1.53a.75.75 0 000-1.06z"></path><path d="M10.116 1.5A.75.75 0 008.991.85l-4.28 2.517a.75.75 0 00-.375.65v7.5a.75.75 0 00.375.65l4.28 2.517a.75.75 0 001.125-.65v-9.1a.75.75 0 00-.375-.65L10.116 1.5z"></path>';
          }
        } else {
          volumeSlider.value = 100;
          if (youtubePlayer && isPlayerReady) {
            controlYouTubePlayer('setVolume', 100);
          }
          const volumeIcon = volumeBtn.querySelector('#tgmusic-volume-icon, #tgmusic-mini-volume-icon');
          if (volumeIcon) {
            volumeIcon.innerHTML = '<path d="M9.741.85a.75.75 0 01.375.65v13a.75.75 0 01-1.125.65l-4.28-2.517a.75.75 0 00-.375-.65H2.75A1.75 1.75 0 011 10.75v-5.5A1.75 1.75 0 012.75 3.5h1.592a.75.75 0 00.375-.65L9.216.851a.75.75 0 01.525-.001zM5.765 4.987L9 7.071v1.858L5.765 11.013a.75.75 0 01-.515.21H2.75A.25.25 0 012.5 11v-5.5a.25.25 0 01.25-.25h2.5a.75.75 0 01.515.237z"></path><path d="M14.5 7.25a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53zm-1 2a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53zm-1 2a.75.75 0 01.25.53v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.25-.53z"></path>';
          }
        }
      });
    }

    // Обработка клика на прогресс-баре основного плеера
    if (progressContainer && progressBar) {
      progressContainer.addEventListener('click', (e) => {
        seekToPosition(e, progressContainer);
      });
      
      // Поддержка перетаскивания
      let isDragging = false;
      progressContainer.addEventListener('mousedown', (e) => {
        isDragging = true;
        seekToPosition(e, progressContainer);
      });
      
      document.addEventListener('mousemove', (e) => {
        if (isDragging) {
          seekToPosition(e, progressContainer);
        }
      });
      
      document.addEventListener('mouseup', () => {
        isDragging = false;
      });
    }
  }

  // Хранение данных о текущем треке YouTube
  let youtubeTrackData = {
    currentTime: 0,
    duration: 0,
    lastUpdate: 0
  };

  // Запрос данных от YouTube iframe - упрощенная версия с кэшированием
  function requestYouTubeData(func) {
    return new Promise((resolve) => {
      if (!youtubePlayer || !isPlayerReady) {
        resolve(func === 'getCurrentTime' ? youtubeTrackData.currentTime : youtubeTrackData.duration);
        return;
      }

      const iframe = youtubePlayer;
      if (!iframe.contentWindow) {
        resolve(func === 'getCurrentTime' ? youtubeTrackData.currentTime : youtubeTrackData.duration);
        return;
      }

      // Кэшированные данные, если недавно обновлялись
      const now = Date.now();
      if (now - youtubeTrackData.lastUpdate < 200 && func === 'getCurrentTime') {
        resolve(youtubeTrackData.currentTime);
        return;
      }

      // Отправляем команду
      try {
        iframe.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: func
        }), 'https://www.youtube.com');
      } catch (e) {
        console.error('Error sending command:', e);
      }

      // Возвращаем кэшированное значение
      resolve(func === 'getCurrentTime' ? youtubeTrackData.currentTime : youtubeTrackData.duration);
    });
  }

  // Обработка сообщений от YouTube для обновления данных
  function handleYouTubeProgressMessage(event) {
    if (event.origin !== 'https://www.youtube.com') return;
    
    try {
      const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      
      // Обновление данных о времени
      if (data.event === 'infoDelivery' && data.info) {
        if (data.info.currentTime !== undefined) {
          youtubeTrackData.currentTime = data.info.currentTime;
          youtubeTrackData.lastUpdate = Date.now();
        }
        if (data.info.duration !== undefined && data.info.duration > 0) {
          youtubeTrackData.duration = data.info.duration;
        }
      }
    } catch (e) {
      // Игнорируем ошибки
    }
  }

  // Отслеживание прогресса воспроизведения
  let syncCounter = 0;
  
  function startProgressTracking() {
    stopProgressTracking();
    syncCounter = 0;
    
    // Для YouTube используем обновление через кэш и запросы
    if (currentTrack && currentTrack.source === 'youtube') {
      progressInterval = setInterval(() => {
        if (youtubePlayer && isPlayerReady && currentTrack) {
          syncCounter++;
          
          // Используем кэшированные данные и обновляем через команды
          if (youtubeTrackData.duration > 0) {
            // Определяем, играет ли трек
            const playBtn = document.getElementById('tgmusic-play-pause');
            const pauseIcon = playBtn?.querySelector('#tgmusic-pause-icon');
            const isPlaying = pauseIcon && pauseIcon.style.display !== 'none';
            
            if (isPlaying) {
              // Увеличиваем текущее время
              youtubeTrackData.currentTime += 0.5; // Обновляем каждые 500мс
              if (youtubeTrackData.currentTime >= youtubeTrackData.duration) {
                youtubeTrackData.currentTime = youtubeTrackData.duration;
                // Трек закончился - переключаем на следующий
                updatePlayPauseButtons(false);
                stopProgressTracking();
                setTimeout(() => {
                  playNextTrack();
                }, 300);
                return; // Прерываем цикл
              }
            }
            
            // Обновляем отображение
            updateProgress(youtubeTrackData.currentTime, youtubeTrackData.duration);
            
            // Периодически запрашиваем актуальное время для синхронизации (каждые 3 секунды)
            if (syncCounter % 6 === 0) {
              requestYouTubeData('getCurrentTime').then(time => {
                if (time !== null && !isNaN(time) && time >= 0) {
                  youtubeTrackData.currentTime = time;
                  
                  // Проверяем, не закончился ли трек
                  if (time >= youtubeTrackData.duration - 0.5 && youtubeTrackData.duration > 0) {
                    updatePlayPauseButtons(false);
                    stopProgressTracking();
                    setTimeout(() => {
                      playNextTrack();
                    }, 300);
                    return;
                  }
                  
                  updateProgress(time, youtubeTrackData.duration);
                }
              });
              
              // Периодически обновляем длительность
              requestYouTubeData('getDuration').then(duration => {
                if (duration && duration > 0) {
                  if (Math.abs(duration - youtubeTrackData.duration) > 1 || youtubeTrackData.duration === 0) {
                    youtubeTrackData.duration = duration;
                  }
                }
              });
            }
          } else {
            // Пытаемся получить длительность, если еще не получена
            if (syncCounter % 2 === 0) {
              requestYouTubeData('getDuration').then(duration => {
                if (duration && duration > 0) {
                  youtubeTrackData.duration = duration;
                  youtubeTrackData.currentTime = 0;
                  updateProgress(0, duration);
                }
              });
            }
          }
        }
      }, 500); // Обновляем каждые 500мс для плавности
    } else {
      // Для других источников используем базовое обновление
      progressInterval = setInterval(() => {
        // Можно добавить логику для SoundCloud/Bandcamp
      }, 1000);
    }
  }

  function stopProgressTracking() {
    if (progressInterval) {
      clearInterval(progressInterval);
      progressInterval = null;
    }
  }

  // Перемотка к позиции
  function seekToPosition(e, container) {
    if (!youtubePlayer || !isPlayerReady) return;
    
    const rect = container.getBoundingClientRect();
    const percent = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    
    // Для YouTube
    if (currentTrack && currentTrack.source === 'youtube') {
      const duration = youtubeTrackData.duration || 0;
      if (duration > 0) {
        const seekTime = duration * percent;
        controlYouTubePlayer('seekTo', seekTime);
        // Обновляем прогресс немедленно
        youtubeTrackData.currentTime = seekTime;
        updateProgress(seekTime, duration);
      } else {
        // Если длительность неизвестна, запрашиваем
        requestYouTubeData('getDuration').then(duration => {
          if (duration && duration > 0) {
            youtubeTrackData.duration = duration;
            const seekTime = duration * percent;
            controlYouTubePlayer('seekTo', seekTime);
            youtubeTrackData.currentTime = seekTime;
            updateProgress(seekTime, duration);
          }
        });
      }
    }
    // Для SoundCloud и других источников можно добавить аналогичную логику
  }

  // Воспроизведение предыдущего трека
  function playPreviousTrack() {
    if (currentTrackList.length === 0) {
      return;
    }
    
    // Если это первый трек, переходим к последнему (как в Spotify)
    if (currentTrackIndex <= 0) {
      currentTrackIndex = currentTrackList.length - 1;
    } else {
      currentTrackIndex--;
    }
    
    // Останавливаем текущий трек
    stopProgressTracking();
    if (youtubePlayer && isPlayerReady) {
      try {
        controlYouTubePlayer('pauseVideo');
      } catch (e) {
        // Игнорируем ошибки
      }
    }
    
    // Находим элемент трека в DOM
    const trackElements = document.querySelectorAll('.tgmusic-track');
    if (trackElements[currentTrackIndex]) {
      playTrack(trackElements[currentTrackIndex]);
    } else {
      // Если элементы не найдены, создаем элемент из данных
      const track = currentTrackList[currentTrackIndex];
      if (track) {
        const fakeTrackEl = document.createElement('div');
        fakeTrackEl.dataset.id = track.id;
        fakeTrackEl.dataset.title = track.title;
        fakeTrackEl.dataset.artist = track.artist || 'Unknown Artist';
        fakeTrackEl.dataset.thumbnail = track.thumbnail || '';
        fakeTrackEl.dataset.source = track.source || 'youtube';
        playTrack(fakeTrackEl);
      }
    }
  }

  // Воспроизведение следующего трека
  function playNextTrack() {
    if (currentTrackList.length === 0) {
      return;
    }
    
    // Если это последний трек, начинаем сначала (как в Spotify)
    if (currentTrackIndex >= currentTrackList.length - 1) {
      currentTrackIndex = 0;
    } else {
      currentTrackIndex++;
    }
    
    // Останавливаем текущий трек
    stopProgressTracking();
    if (youtubePlayer && isPlayerReady) {
      try {
        controlYouTubePlayer('pauseVideo');
      } catch (e) {
        // Игнорируем ошибки
      }
    }
    
    // Находим элемент трека в DOM
    const trackElements = document.querySelectorAll('.tgmusic-track');
    if (trackElements[currentTrackIndex]) {
      playTrack(trackElements[currentTrackIndex]);
    } else {
      // Если элементы не найдены, создаем элемент из данных
      const track = currentTrackList[currentTrackIndex];
      if (track) {
        const fakeTrackEl = document.createElement('div');
        fakeTrackEl.dataset.id = track.id;
        fakeTrackEl.dataset.title = track.title;
        fakeTrackEl.dataset.artist = track.artist || 'Unknown Artist';
        fakeTrackEl.dataset.thumbnail = track.thumbnail || '';
        fakeTrackEl.dataset.source = track.source || 'youtube';
        playTrack(fakeTrackEl);
      }
    }
  }

  // Обновление прогресса
  function updateProgress(currentTime, duration) {
    if (!duration || duration === 0 || isNaN(duration)) return;
    
    const percent = Math.min(100, Math.max(0, (currentTime / duration) * 100));
    
    // Основной плеер
    const playerProgress = document.getElementById('tgmusic-player-progress');
    const playerCurrentTime = document.getElementById('tgmusic-player-current-time');
    const playerTotalTime = document.getElementById('tgmusic-player-total-time');
    
    if (playerProgress) {
      playerProgress.style.width = percent + '%';
    }
    if (playerCurrentTime) {
      playerCurrentTime.textContent = formatTime(currentTime);
    }
    if (playerTotalTime) {
      playerTotalTime.textContent = formatTime(duration);
    }
    
    // Мини-плеер
    const miniProgress = document.getElementById('tgmusic-mini-progress');
    const miniCurrentTime = document.getElementById('tgmusic-mini-current-time');
    const miniTotalTime = document.getElementById('tgmusic-mini-total-time');
    
    if (miniProgress) {
      miniProgress.style.width = percent + '%';
    }
    if (miniCurrentTime) {
      miniCurrentTime.textContent = formatTime(currentTime);
    }
    if (miniTotalTime) {
      miniTotalTime.textContent = formatTime(duration);
    }
  }

  // Форматирование времени
  function formatTime(seconds) {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  // Обновление кнопок play/pause
  function updatePlayPauseButtons(playing) {
    const btn = document.getElementById('tgmusic-play-pause');
    const miniBtn = document.getElementById('tgmusic-mini-play-pause');
    const playIcon = document.getElementById('tgmusic-play-icon');
    const pauseIcon = document.getElementById('tgmusic-pause-icon');
    const miniPlayIcon = document.getElementById('tgmusic-mini-play-icon');
    const miniPauseIcon = document.getElementById('tgmusic-mini-pause-icon');
    
    if (playIcon && pauseIcon) {
      playIcon.style.display = playing ? 'none' : 'block';
      pauseIcon.style.display = playing ? 'block' : 'none';
    }
    if (miniPlayIcon && miniPauseIcon) {
      miniPlayIcon.style.display = playing ? 'none' : 'block';
      miniPauseIcon.style.display = playing ? 'block' : 'none';
    }
  }

  // Экранирование HTML
  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }


  // Обработка ошибок Telegram (предотвращение конфликтов)
  const originalErrorHandler = window.onerror;
  window.onerror = function(msg, url, line, col, error) {
    // Игнорируем ошибки от Telegram, связанные с нашим кодом
    if (msg && typeof msg === 'string') {
      if (msg.includes('startsWith') && msg.includes('appImManager')) {
        return true; // Подавляем ошибку
      }
      if (msg.includes('toLowerCase') && msg.includes('shortcutListener')) {
        return true; // Подавляем ошибку
      }
    }
    
    // Вызываем оригинальный обработчик для других ошибок
    if (originalErrorHandler) {
      return originalErrorHandler(msg, url, line, col, error);
    }
    return false;
  };

  // Запуск после загрузки страницы
  function initExtension() {
    const version = getTelegramVersion();
    console.log('Telegram Music Extension: Initializing for version', version);
    
    // Используем requestIdleCallback если доступен, иначе setTimeout
    const scheduleInit = (callback, delay) => {
      if (window.requestIdleCallback) {
        window.requestIdleCallback(callback, { timeout: delay });
      } else {
        setTimeout(callback, delay);
      }
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        scheduleInit(addMusicTab, 1000);
      });
    } else {
      scheduleInit(addMusicTab, 1000);
    }

    // Повторная попытка через некоторое время для разных версий
    scheduleInit(addMusicTab, 3000);
    scheduleInit(addMusicTab, 6000);
  }

  initExtension();
})();

