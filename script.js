/**
 * SkyFlow Weather Dashboard - Application Logic
 * Demonstrates: Async/Await, Fetch API, State Management, LocalStorage,
 * Timezone Formatting, and DOM Manipulation.
 */

// ==========================================================================
// 1. STATE & CONSTANTS
// ==========================================================================
const DEFAULT_CITY = 'London';
const STORAGE_KEY = 'skyflow_search_history';
const MAX_HISTORY_ITEMS = 5;

let state = {
  currentCityMeta: null, // Stores { name, country, lat, lon, timezone }
  recentSearches: []
};

// WMO Weather Codes to Description, Icon, and Theme mapping
// Mappings based on Open-Meteo guidelines
const WEATHER_MAPPING = {
  0: { desc: "Clear Sky", icon: "sun", theme: "bg-sunny" },
  1: { desc: "Mainly Clear", icon: "cloud-sun", theme: "bg-cloudy" },
  2: { desc: "Partly Cloudy", icon: "cloud-sun", theme: "bg-cloudy" },
  3: { desc: "Overcast", icon: "cloud", theme: "bg-cloudy" },
  45: { desc: "Foggy", icon: "cloud", theme: "bg-cloudy" },
  48: { desc: "Depositing Rime Fog", icon: "cloud", theme: "bg-cloudy" },
  51: { desc: "Light Drizzle", icon: "cloud-drizzle", theme: "bg-rainy" },
  53: { desc: "Moderate Drizzle", icon: "cloud-drizzle", theme: "bg-rainy" },
  55: { desc: "Dense Drizzle", icon: "cloud-drizzle", theme: "bg-rainy" },
  56: { desc: "Light Freezing Drizzle", icon: "cloud-snow", theme: "bg-snowy" },
  57: { desc: "Dense Freezing Drizzle", icon: "cloud-snow", theme: "bg-snowy" },
  61: { desc: "Slight Rain", icon: "cloud-rain", theme: "bg-rainy" },
  63: { desc: "Moderate Rain", icon: "cloud-rain", theme: "bg-rainy" },
  65: { desc: "Heavy Rain", icon: "cloud-rain-wind", theme: "bg-rainy" },
  66: { desc: "Light Freezing Rain", icon: "cloud-snow", theme: "bg-snowy" },
  67: { desc: "Heavy Freezing Rain", icon: "cloud-snow", theme: "bg-snowy" },
  71: { desc: "Slight Snowfall", icon: "snowflake", theme: "bg-snowy" },
  73: { desc: "Moderate Snowfall", icon: "snowflake", theme: "bg-snowy" },
  75: { desc: "Heavy Snowfall", icon: "snowflake", theme: "bg-snowy" },
  77: { desc: "Snow Grains", icon: "snowflake", theme: "bg-snowy" },
  80: { desc: "Slight Rain Showers", icon: "cloud-rain", theme: "bg-rainy" },
  81: { desc: "Moderate Rain Showers", icon: "cloud-rain-wind", theme: "bg-rainy" },
  82: { desc: "Violent Rain Showers", icon: "cloud-rain-wind", theme: "bg-rainy" },
  85: { desc: "Slight Snow Showers", icon: "cloud-snow", theme: "bg-snowy" },
  86: { desc: "Heavy Snow Showers", icon: "snowflake", theme: "bg-snowy" },
  95: { desc: "Thunderstorm", icon: "cloud-lightning", theme: "bg-stormy" },
  96: { desc: "Thunderstorm with Hail", icon: "cloud-lightning", theme: "bg-stormy" },
  99: { desc: "Thunderstorm with Heavy Hail", icon: "cloud-lightning", theme: "bg-stormy" }
};

// ==========================================================================
// 2. DOM ELEMENTS CACHE
// ==========================================================================
const elements = {
  currentDateTime: document.getElementById('current-datetime'),
  searchInput: document.getElementById('search-input'),
  searchBtn: document.getElementById('search-btn'),
  recentSearchesList: document.getElementById('recent-searches-list'),
  loadingOverlay: document.getElementById('loading-overlay'),
  errorBanner: document.getElementById('error-banner'),
  errorMessage: document.getElementById('error-message'),
  errorCloseBtn: document.getElementById('error-close-btn'),
  weatherContent: document.getElementById('weather-content'),
  
  // Weather Info Displays
  cityDisplay: document.getElementById('city-display'),
  localTimeDisplay: document.getElementById('local-time-display'),
  tempValue: document.getElementById('temp-value'),
  weatherIconContainer: document.getElementById('weather-icon-container'),
  weatherDesc: document.getElementById('weather-desc'),
  refreshBtn: document.getElementById('refresh-btn'),
  
  // Stats
  feelsLikeVal: document.getElementById('feels-like-val'),
  humidityVal: document.getElementById('humidity-val'),
  windSpeedVal: document.getElementById('wind-speed-val'),
  visibilityVal: document.getElementById('visibility-val')
};

// ==========================================================================
// 3. API INTEGRATION
// ==========================================================================

/**
 * Searches geocoding API for city coordinates.
 * @param {string} city - The name of the city to search for.
 * @returns {Promise<Object>} City metadata.
 */
async function fetchCityCoordinates(city) {
  const cleanCityName = encodeURIComponent(city.trim());
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${cleanCityName}&count=1&language=en&format=json`;

  try {
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`Geocoding server responded with status: ${response.status}`);
    }

    const data = await response.json();
    
    if (!data.results || data.results.length === 0) {
      throw new Error(`Location "${city}" not found. Please verify spelling.`);
    }

    const result = data.results[0];
    return {
      name: result.name,
      country: result.country_code ? result.country_code.toUpperCase() : '',
      adminArea: result.admin1 || '',
      lat: result.latitude,
      lon: result.longitude,
      timezone: result.timezone || 'auto'
    };
  } catch (err) {
    console.error("Geocoding fetch error:", err);
    throw err;
  }
}

/**
 * Fetches current weather info from Open-Meteo forecast API using lat/lon.
 * @param {number} lat - Latitude.
 * @param {number} lon - Longitude.
 * @param {string} timezone - Timezone identifier.
 * @returns {Promise<Object>} Weather details.
 */
async function fetchWeatherData(lat, lon, timezone) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,visibility&timezone=${encodeURIComponent(timezone)}`;

  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Weather Forecast server responded with status: ${response.status}`);
    }

    const data = await response.json();
    
    if (!data.current) {
      throw new Error("Failed to read current weather data format.");
    }

    return data.current;
  } catch (err) {
    console.error("Weather Forecast fetch error:", err);
    throw err;
  }
}

// ==========================================================================
// 4. BUSINESS LOGIC & STATE HANDLING
// ==========================================================================

/**
 * Main orchestrator function for searching weather.
 * Handles loading spinner, coordinate fetching, weather fetching,
 * UI updates, storage saving, and error states.
 * @param {string} cityName - Name of the city to query.
 */
async function searchCity(cityName) {
  if (!cityName || cityName.trim() === "") return;
  
  showLoading(true);
  hideError();

  try {
    // 1. Get Coordinates
    const cityMeta = await fetchCityCoordinates(cityName);
    
    // 2. Fetch Weather using Coordinates
    const weatherData = await fetchWeatherData(cityMeta.lat, cityMeta.lon, cityMeta.timezone);
    
    // 3. Store metadata in state
    state.currentCityMeta = cityMeta;

    // 4. Update the View
    updateWeatherUI(weatherData, cityMeta);

    // 5. Save successfully fetched city to history
    saveSearchToHistory(cityMeta.name);

  } catch (error) {
    showError(error.message || "An unexpected error occurred while fetching data.");
  } finally {
    showLoading(false);
  }
}

/**
 * Maps WMO code and day/night state to a theme class, description, and icon.
 * @param {number} code - WMO weather code.
 * @param {number} isDay - 1 for day, 0 for night.
 * @returns {Object} Mapped details containing desc, icon, theme.
 */
function getWeatherConfig(code, isDay) {
  const config = WEATHER_MAPPING[code] || { desc: "Unknown", icon: "help-circle", theme: "bg-default" };
  
  // Refine for night overrides
  let iconName = config.icon;
  let themeName = config.theme;
  
  if (!isDay) {
    if (code === 0) {
      iconName = "moon";
      themeName = "bg-night";
    } else if (code === 1 || code === 2) {
      iconName = "cloud-moon";
      themeName = "bg-night";
    } else {
      themeName = "bg-night";
    }
  }

  return {
    desc: config.desc,
    icon: iconName,
    theme: themeName
  };
}

// ==========================================================================
// 5. DOM UPDATES & VIEW CONTROLLERS
// ==========================================================================

/**
 * Renders loaded data to components.
 * @param {Object} weather - The weather parameters.
 * @param {Object} meta - The city details.
 */
function updateWeatherUI(weather, meta) {
  // Display name with state/region if available, else just country
  const locationText = meta.adminArea && meta.adminArea !== meta.name 
    ? `${meta.name}, ${meta.adminArea}, ${meta.country}`
    : `${meta.name}, ${meta.country}`;
  
  elements.cityDisplay.textContent = locationText;
  
  // Parse local time of queried city
  updateLocalTimeDisplay(meta.timezone);

  // Set temperatures
  elements.tempValue.textContent = Math.round(weather.temperature_2m);
  elements.feelsLikeVal.textContent = `${Math.round(weather.apparent_temperature)}°C`;
  
  // Set other properties
  elements.humidityVal.textContent = `${weather.relative_humidity_2m}%`;
  elements.windSpeedVal.textContent = `${weather.wind_speed_10m.toFixed(1)} km/h`;
  
  // Open-Meteo returns visibility in meters; convert to km
  const visibilityKm = (weather.visibility / 1000).toFixed(1);
  elements.visibilityVal.textContent = `${visibilityKm} km`;

  // Get condition config
  const condition = getWeatherConfig(weather.weather_code, weather.is_day);

  // Set Description
  elements.weatherDesc.textContent = condition.desc;

  // Set Icon
  elements.weatherIconContainer.innerHTML = `<i data-lucide="${condition.icon}" id="weather-icon" class="main-weather-icon"></i>`;

  // Update Dynamic Background
  updateDynamicBackground(condition.theme);

  // Re-instantiate Lucide SVG Icons for dynamically generated tags
  lucide.createIcons();

  // Scroll current weather into view on small screens
  if (window.innerWidth <= 820) {
    elements.weatherContent.scrollIntoView({ behavior: 'smooth' });
  }
}

/**
 * Updates dynamic theme classes on the document body.
 * @param {string} newClass - The weather theme class to apply.
 */
function updateDynamicBackground(newClass) {
  // Remove all potential weather background classes
  const classesToRemove = ['bg-sunny', 'bg-cloudy', 'bg-rainy', 'bg-snowy', 'bg-stormy', 'bg-night', 'bg-default'];
  document.body.classList.remove(...classesToRemove);
  
  // Add new theme class
  document.body.classList.add(newClass);
}

/**
 * Calculates and formats local date/time of queried timezone.
 * @param {string} timezone - Timezone identifier.
 */
function updateLocalTimeDisplay(timezone) {
  try {
    const timeOptions = {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    };

    const dateOptions = {
      timeZone: timezone,
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    };

    const localTime = new Date().toLocaleString('en-US', timeOptions);
    const localDate = new Date().toLocaleString('en-US', dateOptions);

    elements.localTimeDisplay.textContent = `Local Time: ${localDate} • ${localTime}`;
  } catch (e) {
    console.error("Error formatting local time:", e);
    elements.localTimeDisplay.textContent = "";
  }
}

/**
 * Periodically updates the current datetime in the app header (Browser Local Time).
 */
function updateHeaderTime() {
  const options = {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  };
  elements.currentDateTime.textContent = new Date().toLocaleString('en-US', options);
}

// ==========================================================================
// 6. STORAGE & HISTORY ACTIONS
// ==========================================================================

/**
 * Saves successfully searched city to search history list.
 * @param {string} cityName - Name of the city to save.
 */
function saveSearchToHistory(cityName) {
  // Clean duplicate items (case insensitive check)
  state.recentSearches = state.recentSearches.filter(
    item => item.toLowerCase() !== cityName.toLowerCase()
  );

  // Insert to the front
  state.recentSearches.unshift(cityName);

  // Cap length
  if (state.recentSearches.length > MAX_HISTORY_ITEMS) {
    state.recentSearches.pop();
  }

  // Save to LocalStorage
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.recentSearches));

  // Re-render
  renderRecentSearches();
}

/**
 * Loads search history from LocalStorage.
 */
function loadSearchHistory() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      state.recentSearches = JSON.parse(stored);
    } else {
      state.recentSearches = [];
    }
  } catch (e) {
    console.error("Could not parse search history:", e);
    state.recentSearches = [];
  }
}

/**
 * Renders history list pills in the sidebar.
 */
function renderRecentSearches() {
  elements.recentSearchesList.innerHTML = '';

  if (state.recentSearches.length === 0) {
    elements.recentSearchesList.innerHTML = '<span class="no-history-msg">No recent searches</span>';
    return;
  }

  state.recentSearches.forEach(city => {
    const pill = document.createElement('button');
    pill.className = 'history-pill';
    pill.type = 'button';
    pill.setAttribute('aria-label', `Search weather for ${city}`);
    pill.innerHTML = `
      <i data-lucide="history" class="meta-icon"></i>
      <span>${city}</span>
    `;

    pill.addEventListener('click', () => {
      elements.searchInput.value = city;
      searchCity(city);
    });

    elements.recentSearchesList.appendChild(pill);
  });

  // Re-bind Lucide icons inside pills
  lucide.createIcons();
}

// ==========================================================================
// 7. DIALOGS, LOADING OVERLAYS, & NOTIFICATION HANDLERS
// ==========================================================================

/**
 * Toggles loader overlay view.
 * @param {boolean} isLoading - Shows spinner if true.
 */
function showLoading(isLoading) {
  if (isLoading) {
    elements.loadingOverlay.classList.remove('hidden');
    elements.searchBtn.disabled = true;
    elements.searchBtn.textContent = 'Searching...';
  } else {
    elements.loadingOverlay.classList.add('hidden');
    elements.searchBtn.disabled = false;
    elements.searchBtn.textContent = 'Search';
  }
}

/**
 * Displays user-friendly error banners.
 * @param {string} msg - Message payload.
 */
function showError(msg) {
  elements.errorMessage.textContent = msg;
  elements.errorBanner.classList.remove('hidden');
}

/**
 * Hides the error banner.
 */
function hideError() {
  elements.errorBanner.classList.add('hidden');
}

// ==========================================================================
// 8. EVENT BINDING & INITIALIZATION
// ==========================================================================

function initEvents() {
  // Click Search
  elements.searchBtn.addEventListener('click', () => {
    const query = elements.searchInput.value.trim();
    if (query) searchCity(query);
  });

  // Enter Key Search
  elements.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const query = elements.searchInput.value.trim();
      if (query) searchCity(query);
    }
  });

  // Click Refresh
  elements.refreshBtn.addEventListener('click', () => {
    if (state.currentCityMeta) {
      searchCity(state.currentCityMeta.name);
    } else {
      searchCity(DEFAULT_CITY);
    }
  });

  // Close Error Banner
  elements.errorCloseBtn.addEventListener('click', hideError);
}

/**
 * Initialization lifecycle function.
 */
function init() {
  // Start Browser Time Updates
  updateHeaderTime();
  setInterval(updateHeaderTime, 60000);

  // Initialize Icons
  lucide.createIcons();

  // Load Search History
  loadSearchHistory();
  renderRecentSearches();

  // Load default landing city
  searchCity(DEFAULT_CITY);

  // Attach elements events
  initEvents();
}

// Start app once DOM is ready
document.addEventListener('DOMContentLoaded', init);
