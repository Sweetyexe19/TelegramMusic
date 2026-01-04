// Service Worker для расширения
chrome.runtime.onInstalled.addListener(() => {
  console.log('Telegram Music extension installed');
});

// Обработка сообщений от content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'searchMusic') {
    const source = request.source || 'youtube'; // youtube, soundcloud, spotify, bandcamp, twitter, all
    searchMusic(request.query, source)
      .then(results => sendResponse({ success: true, results }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; // Асинхронный ответ
  }
  
  if (request.action === 'getStreamUrl') {
    getStreamUrl(request.videoId, request.source)
      .then(url => sendResponse({ success: true, url }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
});

// Универсальная функция поиска
async function searchMusic(query, source) {
  if (source === 'all') {
    // Поиск по всем источникам параллельно
    const results = await Promise.allSettled([
      searchYouTubeMusic(query).catch(() => []),
      searchSoundCloud(query).catch(() => []),
      searchSpotify(query).catch(() => []),
      searchBandcamp(query).catch(() => []),
      searchTwitter(query).catch(() => [])
    ]);
    
    const allTracks = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && Array.isArray(result.value)) {
        allTracks.push(...result.value);
      }
    });
    
    return allTracks.slice(0, 30); // Максимум 30 треков
  }
  
  // Поиск по конкретному источнику
  switch (source) {
    case 'soundcloud':
      return await searchSoundCloud(query);
    case 'spotify':
      return await searchSpotify(query);
    case 'bandcamp':
      return await searchBandcamp(query);
    case 'twitter':
      return await searchTwitter(query);
    case 'youtube':
    default:
      return await searchYouTubeMusic(query);
  }
}

// Поиск музыки через YouTube Music (парсинг)
let lastRequestTime = 0;
const MIN_REQUEST_INTERVAL = 2000; // Минимум 2 секунды между запросами для защиты от FLOOD_WAIT

async function searchYouTubeMusic(query) {
  // Защита от частых запросов
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;
  if (timeSinceLastRequest < MIN_REQUEST_INTERVAL) {
    const waitTime = MIN_REQUEST_INTERVAL - timeSinceLastRequest;
    await new Promise(resolve => setTimeout(resolve, waitTime));
  }
  lastRequestTime = Date.now();

  try {
    // Парсинг YouTube Music через обычный YouTube поиск с фильтром музыки
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query + ' official audio')}`;
    
    const response = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    
    const html = await response.text();
    
    // Извлечение данных из встроенного JSON
    const ytInitialDataMatch = html.match(/var ytInitialData = ({.+?});/);
    if (ytInitialDataMatch) {
      try {
        const data = JSON.parse(ytInitialDataMatch[1]);
        const tracks = extractTracksFromData(data);
        if (tracks.length > 0) {
          return tracks;
        }
      } catch (e) {
        console.log('JSON parse error, trying regex method');
      }
    }
    
    // Альтернативный метод: парсинг через регулярные выражения
    return await searchYouTubeAlternative(query);
  } catch (error) {
    console.error('Search error:', error);
    // Fallback: используем альтернативный метод
    return await searchYouTubeAlternative(query);
  }
}

// Извлечение треков из ytInitialData
function extractTracksFromData(data) {
  const tracks = [];
  
  try {
    const contents = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    
    for (const section of contents) {
      const itemSection = section?.itemSectionRenderer;
      if (itemSection) {
        const items = itemSection.contents || [];
        for (const item of items) {
          const videoRenderer = item?.videoRenderer;
          if (videoRenderer) {
            const videoId = videoRenderer.videoId;
            const title = videoRenderer.title?.runs?.[0]?.text || videoRenderer.title?.simpleText || 'Unknown';
            const channel = videoRenderer.ownerText?.runs?.[0]?.text || videoRenderer.ownerText?.simpleText || 'Unknown Artist';
            const thumbnail = videoRenderer.thumbnail?.thumbnails?.[videoRenderer.thumbnail.thumbnails.length - 1]?.url || 
                            `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`;
            const duration = videoRenderer.lengthText?.simpleText || '';
            
            if (videoId && title !== 'Unknown') {
              tracks.push({
                id: videoId,
                title: title,
                artist: channel,
                duration: duration,
                thumbnail: thumbnail
              });
              
              if (tracks.length >= 20) break;
            }
          }
        }
      }
      if (tracks.length >= 20) break;
    }
  } catch (error) {
    console.error('Extract tracks from data error:', error);
  }
  
  return tracks;
}

// Альтернативный метод поиска через обычный YouTube
async function searchYouTubeAlternative(query) {
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query + ' music')}`;
  
  try {
    const response = await fetch(searchUrl);
    const html = await response.text();
    
    // Парсинг HTML для извлечения видео ID и информации
    const videoIdRegex = /"videoId":"([a-zA-Z0-9_-]{11})"/g;
    const titleRegex = /"title":\{"runs":\[\{"text":"([^"]+)"\}/g;
    const channelRegex = /"ownerText":\{"runs":\[\{"text":"([^"]+)"\}/g;
    
    const videoIds = [...new Set([...html.matchAll(videoIdRegex)].map(m => m[1]))];
    const titles = [...html.matchAll(titleRegex)].map(m => m[1]);
    const channels = [...html.matchAll(channelRegex)].map(m => m[1]);
    
    const tracks = [];
    for (let i = 0; i < Math.min(videoIds.length, 20); i++) {
      const id = videoIds[i];
      const title = titles[i] || 'Unknown';
      const artist = channels[i] || 'Unknown Artist';
      
      tracks.push({
        id: id,
        title: title.replace(/\\u0026/g, '&').replace(/\\"/g, '"'),
        artist: artist.replace(/\\u0026/g, '&').replace(/\\"/g, '"'),
        thumbnail: `https://img.youtube.com/vi/${id}/mqdefault.jpg`
      });
    }
    
    return tracks;
  } catch (error) {
    console.error('Alternative search error:', error);
    return [];
  }
}

// Поиск в SoundCloud (без API)
async function searchSoundCloud(query) {
  try {
    // SoundCloud публичный API endpoint (не требует токена для базового поиска)
    const searchUrl = `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=2t9loNQH90kzJcsFCODdigxfp325aq4z&limit=20`;
    
    const response = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    
    if (!response.ok) {
      // Fallback: парсинг HTML страницы
      return await searchSoundCloudHTML(query);
    }
    
    const data = await response.json();
    const tracks = [];
    
    if (data.collection && Array.isArray(data.collection)) {
      for (const track of data.collection.slice(0, 20)) {
        if (track.permalink_url && track.title) {
          tracks.push({
            id: track.permalink_url,
            source: 'soundcloud',
            title: track.title,
            artist: track.user?.username || 'Unknown Artist',
            duration: track.duration ? Math.floor(track.duration / 1000) : 0,
            thumbnail: track.artwork_url?.replace('large', 't500x500') || track.user?.avatar_url || ''
          });
        }
      }
    }
    
    return tracks;
  } catch (error) {
    console.error('SoundCloud search error:', error);
    return await searchSoundCloudHTML(query);
  }
}

// Парсинг SoundCloud через HTML (fallback)
async function searchSoundCloudHTML(query) {
  try {
    const searchUrl = `https://soundcloud.com/search?q=${encodeURIComponent(query)}`;
    const response = await fetch(searchUrl);
    const html = await response.text();
    
    // Парсинг JSON данных из HTML
    const scriptMatch = html.match(/<script>window\.__sc_hydration\s*=\s*(\[.*?\]);<\/script>/);
    if (scriptMatch) {
      try {
        const data = JSON.parse(scriptMatch[1]);
        // Извлечение треков из данных
        const tracks = [];
        // Упрощенный парсинг
        return tracks;
      } catch (e) {
        console.error('SoundCloud HTML parse error:', e);
      }
    }
    
    return [];
  } catch (error) {
    console.error('SoundCloud HTML search error:', error);
    return [];
  }
}

// Поиск в Spotify (через публичные данные)
async function searchSpotify(query) {
  try {
    // Spotify требует авторизацию для API, но можно использовать публичный поиск
    // Используем поиск через веб-интерфейс
    const searchUrl = `https://open.spotify.com/search/${encodeURIComponent(query)}`;
    
    const response = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    });
    
    if (!response.ok) {
      return [];
    }
    
    const html = await response.text();
    const tracks = [];
    
    // Парсинг ссылок на треки из HTML
    // Spotify использует ссылки вида /track/TRACK_ID
    const trackRegex = /href="\/track\/([a-zA-Z0-9]+)"/g;
    const titleRegex = /<title>([^<]+)<\/title>/;
    const matches = [...html.matchAll(trackRegex)];
    
    // Ограничиваем количество результатов
    const uniqueTrackIds = [...new Set(matches.map(m => m[1]))].slice(0, 20);
    
    for (const trackId of uniqueTrackIds) {
      tracks.push({
        id: `spotify:track:${trackId}`,
        source: 'spotify',
        title: `Track ${trackId}`,
        artist: 'Spotify',
        thumbnail: '',
        url: `https://open.spotify.com/track/${trackId}`
      });
    }
    
    // Если не нашли треки, возвращаем пустой массив
    // Spotify сложно парсить без API
    return tracks.length > 0 ? tracks : [];
  } catch (error) {
    console.error('Spotify search error:', error);
    return [];
  }
}

// Поиск в Bandcamp (парсинг HTML)
async function searchBandcamp(query) {
  try {
    const searchUrl = `https://bandcamp.com/search?q=${encodeURIComponent(query)}`;
    
    const response = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    
    if (!response.ok) {
      return [];
    }
    
    const html = await response.text();
    const tracks = [];
    
    // Парсинг результатов поиска Bandcamp
    // Bandcamp использует структурированные данные в HTML
    const trackRegex = /<li[^>]*class="searchresult[^"]*"[^>]*>([\s\S]*?)<\/li>/g;
    let match;
    let count = 0;
    
    while ((match = trackRegex.exec(html)) !== null && count < 20) {
      const itemHtml = match[1];
      
      // Извлечение данных трека
      const titleMatch = itemHtml.match(/<div[^>]*class="heading"[^>]*>.*?<a[^>]*href="([^"]*)"[^>]*>([^<]+)<\/a>/);
      const artistMatch = itemHtml.match(/<div[^>]*class="subhead"[^>]*>([^<]+)</);
      const imgMatch = itemHtml.match(/<img[^>]*src="([^"]*)"[^>]*class="art"/);
      
      if (titleMatch) {
        tracks.push({
          id: titleMatch[1],
          source: 'bandcamp',
          title: titleMatch[2].trim(),
          artist: artistMatch ? artistMatch[1].trim() : 'Unknown Artist',
          thumbnail: imgMatch ? imgMatch[1] : ''
        });
        count++;
      }
    }
    
    return tracks;
  } catch (error) {
    console.error('Bandcamp search error:', error);
    return [];
  }
}

// Поиск в Twitter/X (для музыки)
async function searchTwitter(query) {
  try {
    // Twitter поиск через публичный API (без токена)
    const searchUrl = `https://twitter.com/search?q=${encodeURIComponent(query + ' music')}&f=live`;
    
    const response = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    
    if (!response.ok) {
      return [];
    }
    
    // Twitter теперь требует авторизацию для большинства запросов
    // Возвращаем пустой результат или используем альтернативные методы
    return [];
  } catch (error) {
    console.error('Twitter search error:', error);
    return [];
  }
}

// Получение URL для стриминга
async function getStreamUrl(videoId, source = 'youtube') {
  if (source === 'soundcloud') {
    return videoId; // SoundCloud URL уже готов к использованию
  } else if (source === 'spotify') {
    return videoId; // Spotify URL
  } else if (source === 'bandcamp') {
    return videoId; // Bandcamp URL
  } else {
    // YouTube
    return `https://www.youtube.com/watch?v=${videoId}`;
  }
}

