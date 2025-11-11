// Datos de países con sus coordenadas principales
const countries = {
    spain: { name: "España", lat: 40.4637, lng: -3.7492, flag: "🇪🇸" },
    peru: { name: "Perú", lat: -9.1900, lng: -75.0152, flag: "🇵🇪" },
    usa: { name: "Estados Unidos", lat: 39.8283, lng: -98.5795, flag: "🇺🇸" },
    italy: { name: "Italia", lat: 41.8719, lng: 12.5674, flag: "🇮🇹" },
    norway: { name: "Noruega", lat: 60.4720, lng: 8.4689, flag: "🇳🇴" },
    colombia: { name: "Colombia", lat: 4.5709, lng: -74.2973, flag: "🇨🇴" },
    costarica: { name: "Costa Rica", lat: 9.7489, lng: -83.7534, flag: "🇨🇷" },
    mexico: { name: "México", lat: 23.6345, lng: -102.5528, flag: "🇲🇽" },
    brazil: { name: "Brasil", lat: -14.2350, lng: -51.9253, flag: "🇧🇷" },
    argentina: { name: "Argentina", lat: -38.4161, lng: -63.6167, flag: "🇦🇷" },
    france: { name: "Francia", lat: 46.2276, lng: 2.2137, flag: "🇫🇷" },
    germany: { name: "Alemania", lat: 51.1657, lng: 10.4515, flag: "🇩🇪" },
    portugal: { name: "Portugal", lat: 39.3999, lng: -8.2245, flag: "🇵🇹" },
    uk: { name: "Reino Unido", lat: 55.3781, lng: -3.4360, flag: "🇬🇧" },
    canada: { name: "Canadá", lat: 56.1304, lng: -106.3468, flag: "🇨🇦" },
    chile: { name: "Chile", lat: -35.6751, lng: -71.5430, flag: "🇨🇱" }
};

// Variables globales
let map;
let selectedCountries = [];
let routeLayer;
let markers = [];
let currentRoute = null;
let initialGraphLayer = null;
let arrowsLayer = null;
let graphLayer = null;
const MAX_RENDERED_STREAM_CYCLES = 10000;
let backendCountryKeys = [];
let backendKeyToIndex = {};
let cyclesAbortController = null;
let isStreamingCycles = false;
let cyclesComputed = false;
let lastBestCycle = null; // { order, distance_km, route_names? }
let lastCycleStats = null; // { count, partial, limit_reached, time_limit_reached, execution_time_ms, max_cycles }

// Inicializar la aplicación
document.addEventListener('DOMContentLoaded', function() {
    loadBackendMetadata();
    initializeMap();
    setupEventListeners();
    updateUI();
    setupNavbar();
    drawInitialGraph();
});

function getAdaptiveLimit(n) {
    if (n <= 8) return null; // sin límite
    const table = {
        9: 100000,
        10: 60000,
        11: 40000,
        12: 25000,
        13: 15000,
        14: 10000,
        15: 7000,
        16: 5000
    };
    return table[n] || 5000;
}

function updateLimitNote() {
    const note = document.getElementById('limit-note');
    const text = document.getElementById('limit-note-text');
    if (!note || !text) return;
    const n = selectedCountries.length;
    if (n < 2) {
        note.style.display = 'none';
        return;
    }
    const limit = getAdaptiveLimit(n);
    if (limit === null) {
        text.textContent = `Se evaluarán todos los ciclos hamiltonianos para ${n} países.`;
    } else {
        text.textContent = `Para ${n} países se evaluarán hasta ${limit.toLocaleString()} ciclos hamiltonianos para mantener el rendimiento.`;
    }
    note.style.display = 'block';
}

function setupNavbar() {
    const navToggle = document.querySelector('.nav-toggle');
    const navMenu = document.querySelector('.nav-menu');
    
    navToggle.addEventListener('click', () => {
        navMenu.classList.toggle('active');
    });

    // Smooth scrolling para enlaces del navbar
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            e.preventDefault();
            const target = document.querySelector(this.getAttribute('href'));
            if (target) {
                target.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start'
                });
            }
            navMenu.classList.remove('active');
        });
    });
}

function initializeMap() {
    // Crear mapa centrado en el mundo
    map = L.map('map').setView([20.0, -20.0], 3);
    
    // Añadir capa de tiles
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
    }).addTo(map);
    
    // Inicializar capas
    routeLayer = L.layerGroup().addTo(map);
    initialGraphLayer = L.layerGroup().addTo(map);
    arrowsLayer = L.layerGroup().addTo(map);
    graphLayer = L.layerGroup().addTo(map);
}

function drawInitialGraph() {
    // Limpiar grafo anterior
    if (initialGraphLayer) {
        initialGraphLayer.clearLayers();
    }
    
    // Obtener todos los países
    const allCountries = Object.entries(countries).map(([key, country]) => ({
        key,
        name: country.name,
        lat: country.lat,
        lng: country.lng,
        flag: country.flag
    }));
    
    // Dibujar todos los países como marcadores
    allCountries.forEach(country => {
        const marker = L.marker([country.lat, country.lng])
            .bindPopup(`
                <div class="route-popup">
                    <h3>${country.flag} ${country.name}</h3>
                    <p>País disponible</p>
                    <p>Haz clic en el botón para seleccionar</p>
                </div>
            `).addTo(initialGraphLayer);
    });
    
    // Dibujar conexiones entre todos los países (grafo completo)
    for (let i = 0; i < allCountries.length; i++) {
        for (let j = i + 1; j < allCountries.length; j++) {
            const country1 = allCountries[i];
            const country2 = allCountries[j];
            
            // Calcular distancia
            const distance = calculateDistance(country1.lat, country1.lng, country2.lat, country2.lng);
            
            // Crear línea entre países
            L.polyline([
                [country1.lat, country1.lng],
                [country2.lat, country2.lng]
            ], {
                color: '#7f8c8d',
                weight: 1,
                opacity: 0.4,
                dashArray: '8, 8'
            }).bindPopup(`
                <div class="route-popup">
                    <h3><i class="fas fa-route"></i> ${country1.flag} ${country1.name} ↔ ${country2.flag} ${country2.name}</h3>
                    <p class="distance">${distance.toFixed(0)} km</p>
                    <p>Conexión disponible</p>
                </div>
            `).addTo(initialGraphLayer);
        }
    }
    
    // Ajustar vista para mostrar todos los países
    const bounds = L.latLngBounds(allCountries.map(country => [country.lat, country.lng]));
    map.fitBounds(bounds.pad(0.1));
}

async function loadBackendMetadata(force = false) {
    if (backendCountryKeys.length && !force) {
        return backendCountryKeys;
    }
    try {
        const response = await fetch('http://127.0.0.1:8000/countries');
        if (!response.ok) {
            return backendCountryKeys;
        }
        const data = await response.json();
        backendCountryKeys = Array.isArray(data.countries)
            ? data.countries.map(item => item.key)
            : [];
        backendKeyToIndex = {};
        backendCountryKeys.forEach((key, idx) => {
            backendKeyToIndex[key] = idx;
        });
    } catch (error) {
        console.warn('No se pudo obtener la lista de países del backend', error);
    }
    return backendCountryKeys;
}

function calculateDistance(lat1, lng1, lat2, lng2) {
    const R = 6371; // Radio de la Tierra en km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

function setupEventListeners() {
    // Selector de país
    document.getElementById('country-select').addEventListener('change', function() {
        const countryKey = this.value;
        const addBtn = document.getElementById('add-destination');
        
        addBtn.disabled = !countryKey;
    });
    
    // Botón agregar destino
    document.getElementById('add-destination').addEventListener('click', function() {
        const countryKey = document.getElementById('country-select').value;
        
        if (countryKey) {
            const country = countries[countryKey];
            
            // Verificar si ya está seleccionado
            if (!selectedCountries.find(c => c.key === countryKey)) {
                selectedCountries.push({
                    key: countryKey,
                    name: country.name,
                    lat: country.lat,
                    lng: country.lng,
                    flag: country.flag,
                    globalIndex: backendKeyToIndex[countryKey] ?? null
                });
                
                resetCyclesState();
                updateUI();
                updateMap();
                
                document.getElementById('country-select').value = '';
                this.disabled = true;
                
                showNotification(`${country.flag} ${country.name} agregado exitosamente. Puedes agregar más países.`, 'success');
            } else {
                showNotification('Este país ya está seleccionado', 'error');
            }
        }
    });

    // Generar aleatorio (n)
    const generateBtn = document.getElementById('generate-random');
    if (generateBtn) {
        generateBtn.addEventListener('click', () => {
            const nInput = document.getElementById('n-nodes');
            let n = parseInt(nInput.value, 10);
            if (isNaN(n) || n < 2 || n > 16) {
                showNotification('N debe estar entre 2 y 16', 'error');
                return;
            }
            const allKeys = Object.keys(countries);
            if (n > allKeys.length) {
                showNotification(`No hay suficientes países (disponibles: ${allKeys.length})`, 'error');
                return;
            }
            // Muestreo aleatorio sin repetición
            const shuffled = allKeys.sort(() => Math.random() - 0.5);
            const sample = shuffled.slice(0, n);
            selectedCountries = sample.map(key => ({ key, ...countries[key], globalIndex: backendKeyToIndex[key] ?? null }));
            resetCyclesState();
            updateUI();
            updateMap();
            showNotification(`Generados aleatoriamente ${n} países`, 'success');
            renderMatrix();
        });
    }
    
    // Botón calcular ruta
    document.getElementById('calculate-route').addEventListener('click', () => {
        if (!validateN()) return;
        calculateRoute();
    });

    // Botón listar ciclos hamiltonianos
    const listCyclesBtn = document.getElementById('list-cycles');
    if (listCyclesBtn) {
        listCyclesBtn.addEventListener('click', async () => {
            if (!validateN()) return;
            await listHamiltonianCycles();
        });
    }
    
    // Botón limpiar todo
    document.getElementById('clear-all').addEventListener('click', clearAll);
}

function validateN() {
    const nInput = document.getElementById('n-nodes');
    // Validar cantidad seleccionada sin imponer igualdad estricta con N
    const count = selectedCountries.length;
    if (count < 2) {
        showNotification('Selecciona al menos 2 países', 'error');
        return false;
    }
    if (count > 16) {
        showNotification('Máximo 16 países soportados', 'error');
        return false;
    }
    if (nInput) {
        let n = parseInt(nInput.value, 10);
        if (!Number.isFinite(n) || n < 2 || n > 16) {
            nInput.value = String(count);
        } else if (n !== count) {
            // Sin bloquear: sincroniza N al número seleccionado
            nInput.value = String(count);
        }
    }
    return true;
}

async function renderMatrix() {
    const container = document.getElementById('matrix-results');
    if (!container) return;
    container.innerHTML = '';
    if (selectedCountries.length < 2) return;
    try {
        const country_keys = selectedCountries.map(c => c.key);
        const response = await fetch('http://127.0.0.1:8000/distances', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ country_keys })
        });
        if (!response.ok) {
            const msg = await response.text();
            throw new Error(`Error del servidor: ${response.status} ${msg}`);
        }
        const data = await response.json();
        container.innerHTML = formatMatrixTable(data.names, data.matrix);
    } catch (e) {
        showNotification('No se pudo obtener la matriz: ' + e.message, 'error');
    }
}

function formatMatrixTable(names, matrix) {
    let html = '<table border="1" style="border-collapse: collapse; width: 100%">';
    html += '<tr><th></th>' + names.map(n => `<th>${n}</th>`).join('') + '</tr>';
    for (let i = 0; i < matrix.length; i++) {
        html += `<tr><th>${names[i]}</th>`;
        for (let j = 0; j < matrix.length; j++) {
            html += `<td style="text-align:center; padding:4px;">${matrix[i][j].toFixed(0)}</td>`;
        }
        html += '</tr>';
    }
    html += '</table>';
    return html;
}

function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.innerHTML = `
        <i class="fas fa-${type === 'success' ? 'check-circle' : 'exclamation-circle'}"></i>
        <span>${message}</span>
    `;
    
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${type === 'success' ? '#27ae60' : '#e74c3c'};
        color: white;
        padding: 15px 20px;
        border-radius: 10px;
        box-shadow: 0 4px 15px rgba(0,0,0,0.2);
        z-index: 10000;
        display: flex;
        align-items: center;
        gap: 10px;
        font-weight: 500;
        animation: slideIn 0.3s ease;
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
    }, 3000);
}

function updateUI() {
    const countryCount = selectedCountries.length;
    document.getElementById('country-count').textContent = countryCount;
    
    const selectedList = document.getElementById('selected-list');
    selectedList.innerHTML = '';
    
    if (selectedCountries.length === 0) {
        selectedList.innerHTML = '<p style="text-align: center; color: #7f8c8d; padding: 20px;">No hay países seleccionados</p>';
    } else {
        selectedCountries.forEach((country, index) => {
            const countryDiv = document.createElement('div');
            countryDiv.className = 'selected-country';
            const isStart = index === 0;
            countryDiv.innerHTML = `
                <span>${country.flag} ${country.name} ${isStart ? '<span style="background:#e67e22;color:#fff;border-radius:6px;padding:2px 6px;margin-left:6px;font-size:12px;">País de partida</span>' : ''}</span>
                <button class="remove-country" onclick="removeCountry('${country.key}')">
                    <i class="fas fa-times"></i>
                </button>
            `;
            selectedList.appendChild(countryDiv);
        });
    }
    
    const calculateBtn = document.getElementById('calculate-route');
    // Solo habilitar cuando haya al menos 2 países y se hayan calculado los ciclos
    calculateBtn.disabled = (countryCount < 2) || !cyclesComputed || isStreamingCycles;

    const listCyclesBtn = document.getElementById('list-cycles');
    if (listCyclesBtn) listCyclesBtn.disabled = countryCount < 2;
    
    if (countryCount === 0) {
        calculateBtn.innerHTML = '<i class="fas fa-route"></i> Calcular Ruta Óptima';
    } else if (countryCount === 1) {
        calculateBtn.innerHTML = '<i class="fas fa-plus"></i> Agrega al menos un país más';
    } else {
        calculateBtn.innerHTML = `<i class="fas fa-route"></i> Calcular Ruta Óptima (${countryCount} países)`;
    }
    updateLimitNote();
}

function removeCountry(countryKey) {
    const removedIndex = selectedCountries.findIndex(c => c.key === countryKey);
    selectedCountries = selectedCountries.filter(c => c.key !== countryKey);
    resetCyclesState();
    updateUI();
    updateMap();
    if (removedIndex === 0 && selectedCountries.length) {
        showNotification(`Nuevo país de partida: ${selectedCountries[0].flag} ${selectedCountries[0].name}`, 'info');
    }
}

function clearAll() {
    const count = selectedCountries.length;
    resetCyclesState();
    selectedCountries = [];
    updateUI();
    updateMap();
    drawInitialGraph();
    if (count > 0) showNotification(`Se eliminaron ${count} países`, 'info');

    const cyclesContainer = document.getElementById('cycles-results');
    if (cyclesContainer) cyclesContainer.innerHTML = '';

    const listBtn = document.getElementById('list-cycles');
    if (listBtn) {
        listBtn.innerHTML = '<i class="fas fa-infinity"></i> Ver Ciclos Hamiltonianos';
        listBtn.disabled = selectedCountries.length < 2;
    }
}

function resetCyclesState() {
    if (cyclesAbortController) {
        try { cyclesAbortController.abort(); } catch {}
    }
    cyclesAbortController = null;
    isStreamingCycles = false;
    cyclesComputed = false;
    lastBestCycle = null;
    lastCycleStats = null;
    const container = document.getElementById('cycles-results');
    if (container) container.innerHTML = '';
    const bestBox = document.getElementById('best-cycle-summary');
    if (bestBox) bestBox.style.display = 'none';
}

function updateMap() {
    markers.forEach(marker => map.removeLayer(marker));
    markers = [];
    arrowsLayer.clearLayers();
    routeLayer.clearLayers();
    graphLayer.clearLayers();
    
    if (selectedCountries.length === 0) {
        drawInitialGraph();
        return;
    }
    if (initialGraphLayer) initialGraphLayer.clearLayers();

    // Dibujar grafo completo entre seleccionados (aristas grises)
    for (let i = 0; i < selectedCountries.length; i++) {
        for (let j = i + 1; j < selectedCountries.length; j++) {
            const a = selectedCountries[i];
            const b = selectedCountries[j];
            L.polyline([[a.lat, a.lng], [b.lat, b.lng]], {
                color: '#bdc3c7', weight: 1, opacity: 0.6, dashArray: '6,6'
            }).addTo(graphLayer);
        }
    }

    selectedCountries.forEach((country, index) => {
        const marker = L.marker([country.lat, country.lng]).addTo(map);
        const isStart = index === 0;
        const content = `
            <div class="route-popup">
                <h3>${country.flag} ${country.name}</h3>
                ${isStart ? '<p style="margin:4px 0 0 0;"><strong>País de partida</strong></p>' : ''}
                <p>Destino ${index + 1}</p>
            </div>
        `;
        marker.bindPopup(content);
        if (isStart) {
            marker.bindTooltip('País de partida', { permanent: true, direction: 'top', offset: [0, -10], className: 'start-tooltip' }).openTooltip();
        }
        markers.push(marker);
    });

    if (selectedCountries.length > 0) {
        const group = new L.featureGroup(markers);
        map.fitBounds(group.getBounds().pad(0.1));
    }
}

async function calculateRoute() {
    if (selectedCountries.length < 2) return;
    if (!cyclesComputed || !lastBestCycle) {
        showNotification('Primero calcula los ciclos hamiltonianos', 'error');
        return;
    }
    
    const loading = document.getElementById('loading');
    const calculateBtn = document.getElementById('calculate-route');
    
    loading.classList.remove('hidden');
    calculateBtn.disabled = true;
    
    try {
        // Usar el mejor ciclo encontrado durante la enumeración
        drawCycleOnMap(lastBestCycle.order);
        const parts = [];
        parts.push(`Mejor ciclo entre ${lastCycleStats?.count || 0} evaluados`);
        if (lastCycleStats?.partial) {
            const lim = lastCycleStats?.max_cycles ? `límite ${lastCycleStats.max_cycles}` : 'límite aplicado';
            parts.push(`(${lim})`);
        }
        parts.push(`Distancia: ${lastBestCycle.distance_km.toFixed(0)} km`);
        showNotification(parts.join(' · '), lastCycleStats?.partial ? 'info' : 'success');
        renderBestCycleSummary();
        renderMatrix();
    } catch (error) {
        console.error('Error al mostrar la ruta:', error);
        showNotification('Error al mostrar la ruta calculada', 'error');
    } finally {
        loading.classList.add('hidden');
        calculateBtn.disabled = false;
    }
}

async function listHamiltonianCycles() {
    if (selectedCountries.length < 2) return;
    const btn = document.getElementById('list-cycles');
    const container = document.getElementById('cycles-results');
    if (!btn || !container) return;

    if (isStreamingCycles) {
        if (cyclesAbortController) {
            cyclesAbortController.abort();
        }
        return;
    }

    cyclesComputed = false;
    lastBestCycle = null;
    lastCycleStats = null;
    container.innerHTML = '<div class="result-item">Enumerando ciclos...</div>';

    cyclesAbortController = new AbortController();
    isStreamingCycles = true;
    btn.innerHTML = '<i class="fas fa-stop"></i> Cancelar enumeración';

    try {
        if (!backendCountryKeys.length) {
            await loadBackendMetadata();
        }

        const params = new URLSearchParams({ stream: 'true' });

        const country_keys = selectedCountries.map(c => c.key);
        const response = await fetch(`http://127.0.0.1:8000/cycles?${params.toString()}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ country_keys }),
            signal: cyclesAbortController.signal
        });

        if (!response.ok) {
            const msg = await response.text();
            throw new Error(`Error del servidor: ${response.status} ${msg}`);
        }

        if (!response.body || !response.body.getReader) {
            throw new Error('Este navegador no soporta respuestas en streaming');
        }

        await consumeCycleStream(response.body.getReader(), container);
    } catch (e) {
        if (e.name === 'AbortError') {
            showNotification('Enumeración de ciclos cancelada', 'info');
        } else {
            console.error('Error al listar ciclos:', e);
            showNotification('Error al listar ciclos: ' + e.message, 'error');
        }
    } finally {
        isStreamingCycles = false;
        if (cyclesAbortController) {
            cyclesAbortController = null;
        }
        btn.innerHTML = '<i class="fas fa-infinity"></i> Ver Ciclos Hamiltonianos';
    }
}

async function consumeCycleStream(reader, container) {
    container.innerHTML = '';

    const summaryEl = document.createElement('div');
    summaryEl.className = 'result-item';
    summaryEl.textContent = 'Enumerando ciclos...';
    container.appendChild(summaryEl);

    const listWrapper = document.createElement('div');
    listWrapper.className = 'result-item';
    listWrapper.style.maxHeight = '260px';
    listWrapper.style.overflow = 'auto';
    listWrapper.innerHTML = '<div style="padding:6px 8px; color:#7f8c8d;">Esperando resultados...</div>';
    container.appendChild(listWrapper);

    const decoder = new TextDecoder();
    let buffer = '';
    let renderedRows = 0;
    let totalCount = 0;
    let partial = false;
    let limitReached = false;
    let timeLimitReached = false;
    let bestCycle = null;
    let headerMaxCycles = null;

    const processLine = raw => {
        if (!raw.trim()) return;
        const event = JSON.parse(raw);
        if (event.type === 'start') {
            const pieces = [];
            pieces.push(`<strong>Países seleccionados:</strong> ${selectedCountries.length}`);
            if (event.max_cycles) { pieces.push(`<strong>Límite de ciclos:</strong> ${event.max_cycles}`); headerMaxCycles = event.max_cycles; }
            if (event.max_seconds) pieces.push(`<strong>Tiempo límite:</strong> ${event.max_seconds}s`);
            summaryEl.innerHTML = pieces.join(' · ') || 'Enumerando ciclos...';
            return;
        }
        if (event.type === 'cycle') {
            totalCount = event.index;
            if (renderedRows < MAX_RENDERED_STREAM_CYCLES) {
                appendCycleRow(listWrapper, event);
                renderedRows += 1;
            }
            summaryEl.innerHTML = `<strong>Ciclos procesados:</strong> ${totalCount}`;
            if (!bestCycle || event.distance_km < bestCycle.distance_km) {
                bestCycle = event;
                drawCycleOnMap(event.order);
            }
            return;
        }
        if (event.type === 'stats') {
            partial = !!event.partial;
            limitReached = !!event.limit_reached;
            timeLimitReached = !!event.time_limit_reached;
            totalCount = event.count;
            const statsParts = [
                `<strong>Ciclos procesados:</strong> ${event.count}`,
                `<strong>Tiempo:</strong> ${event.execution_time_ms} ms`
            ];
            if (partial) {
                statsParts.push(`<strong>Estado:</strong> ${timeLimitReached ? 'tiempo límite alcanzado' : 'límite de ciclos alcanzado'}`);
            }
            summaryEl.innerHTML = statsParts.join(' · ');
            // Guardar resultados globales y habilitar botón de ruta
            lastBestCycle = bestCycle;
            lastCycleStats = {
                count: totalCount,
                partial,
                limit_reached: limitReached,
                time_limit_reached: timeLimitReached,
                execution_time_ms: event.execution_time_ms,
                max_cycles: headerMaxCycles || null,
            };
            cyclesComputed = totalCount > 0;
            isStreamingCycles = false;
            const calcBtn = document.getElementById('calculate-route');
            if (calcBtn) calcBtn.disabled = !cyclesComputed;
            return;
        }
    };

    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop();
            lines.forEach(processLine);
        }
    } catch (error) {
        if (error.name !== 'AbortError') {
            throw error;
        }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
        try {
            processLine(buffer.trim());
        } catch (err) {
            console.warn('No se pudo interpretar un fragmento del stream', err);
        }
    }

    if (renderedRows === 0) {
        listWrapper.innerHTML = '<div style="padding:6px 8px; color:#7f8c8d;">No se encontraron ciclos.</div>';
    } else if (renderedRows >= MAX_RENDERED_STREAM_CYCLES && totalCount > renderedRows) {
        const note = document.createElement('div');
        note.className = 'result-item';
        note.textContent = `Se muestran los primeros ${MAX_RENDERED_STREAM_CYCLES} ciclos. Ajusta el límite si necesitas ver más resultados.`;
        container.appendChild(note);
    }

    if (limitReached) {
        const note = document.createElement('div');
        note.className = 'result-item';
        note.textContent = 'Se alcanzó el límite de ciclos configurado.';
        container.appendChild(note);
    } else if (timeLimitReached) {
        const note = document.createElement('div');
        note.className = 'result-item';
        note.textContent = 'Se alcanzó el límite de tiempo configurado.';
        container.appendChild(note);
    }
}

function renderBestCycleSummary() {
    const box = document.getElementById('best-cycle-summary');
    const text = document.getElementById('best-cycle-text');
    if (!box || !text) return;
    if (!lastBestCycle || !Array.isArray(lastBestCycle.order)) {
        box.style.display = 'none';
        return;
    }
    const names = Array.isArray(lastBestCycle.route_names) && lastBestCycle.route_names.length
        ? lastBestCycle.route_names
        : resolveRouteKeysFromIndices(lastBestCycle.order).map(key => countries[key]?.name || key);
    const routeStr = names.join(' → ');
    const stats = lastCycleStats || {};
    const bits = [];
    bits.push(`Mejor ciclo: ${routeStr}`);
    if (typeof lastBestCycle.distance_km === 'number') {
        bits.push(`Distancia: ${Number(lastBestCycle.distance_km).toFixed(0)} km`);
    }
    if (typeof stats.count === 'number') {
        bits.push(`Procesados: ${stats.count}`);
    }
    if (stats.partial) {
        if (stats.max_cycles) bits.push(`(límite ${stats.max_cycles})`);
        else bits.push(`(resultado parcial)`);
    }
    text.textContent = bits.join(' · ');
    box.style.display = 'block';
}

function appendCycleRow(listWrapper, cycleEvent) {
    if (!listWrapper.dataset.initialized) {
        listWrapper.innerHTML = '';
        listWrapper.dataset.initialized = '1';
    }
    const row = document.createElement('div');
    row.style.cssText = 'padding:6px 8px; border-bottom: 1px solid #eee; font-size: 14px; display:flex; align-items:center; gap:8px;';

    const drawBtn = document.createElement('span');
    drawBtn.title = 'Dibujar ciclo en el mapa';
    drawBtn.style.cssText = 'cursor:pointer; color:#e74c3c; display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; border-radius:50%; border:1px solid #e74c3c;';
    drawBtn.innerHTML = '<i class="fas fa-location-arrow" style="font-size:12px;"></i>';
    drawBtn.addEventListener('click', () => drawCycleOnMap(cycleEvent.order));

    const routeLabel = document.createElement('span');
    routeLabel.style.flex = '1';
    const routeNames = Array.isArray(cycleEvent.route_names) && cycleEvent.route_names.length
        ? cycleEvent.route_names
        : resolveRouteKeysFromIndices(cycleEvent.order).map(key => countries[key]?.name || key);
    routeLabel.textContent = `${cycleEvent.index}. ${routeNames.join(' → ')}`;

    const distance = document.createElement('span');
    distance.style.fontWeight = '600';
    distance.textContent = `${Number(cycleEvent.distance_km).toFixed(2)} km`;

    row.appendChild(drawBtn);
    row.appendChild(routeLabel);
    row.appendChild(distance);
    listWrapper.appendChild(row);
}

function resolveRouteKeysFromIndices(indices) {
    if (!Array.isArray(indices)) return [];
    if (backendCountryKeys.length) {
        return indices
            .map(idx => backendCountryKeys[idx])
            .filter(key => typeof key !== 'undefined');
    }
    return indices
        .map(idx => selectedCountries[idx]?.key)
        .filter(key => typeof key !== 'undefined');
}

function getCountryRenderData(key) {
    if (!key) return null;
    const info = countries[key];
    if (!info) return null;
    return { key, ...info };
}

function drawRoute(result) {
    routeLayer.clearLayers();
    arrowsLayer.clearLayers();

    if (!result || !Array.isArray(result.order) || !result.order.length) {
        return;
    }

    const routeKeys = resolveRouteKeysFromIndices(result.order);
    if (!routeKeys.length) return;

    const coords = [];
    const routeCountries = [];

    routeKeys.forEach(key => {
        const info = getCountryRenderData(key);
        if (info) {
            coords.push([info.lat, info.lng]);
            routeCountries.push(info);
        }
    });

    if (!coords.length) return;

    const routeLine = L.polyline(coords, {
        color: '#e74c3c',
        weight: 4,
        opacity: 0.8,
        smoothFactor: 1
    }).addTo(routeLayer);

    if (L.polylineDecorator) {
        const decorator = L.polylineDecorator(routeLine, {
            patterns: [
                { offset: 25, repeat: 80, symbol: L.Symbol.arrowHead({ pixelSize: 10, pathOptions: { fillOpacity: 1, weight: 0, color: '#e74c3c' } }) }
            ]
        });
        decorator.addTo(arrowsLayer);
    }

    if (Array.isArray(result.edges)) {
        result.edges.forEach((edge, index) => {
            const fromKey = routeKeys[edge.from_idx];
            const toKey = routeKeys[edge.to_idx % routeKeys.length];
            const from = getCountryRenderData(fromKey);
            const to = getCountryRenderData(toKey);
            if (!from || !to) {
                return;
            }
            L.polyline([
                [from.lat, from.lng],
                [to.lat, to.lng]
            ], {
                color: '#3498db',
                weight: 3,
                opacity: 0.7
            }).bindPopup(`
                <div class="route-popup">
                    <h3><i class="fas fa-route"></i> ${from.name} → ${to.name}</h3>
                    <p class="distance">${edge.distance_km} km</p>
                    <p>Tramo ${index + 1} de ${result.edges.length}</p>
                </div>
            `).addTo(routeLayer);
        });
    }

    markers.forEach(marker => map.removeLayer(marker));
    markers = [];

    routeCountries.forEach((country, orderIndex) => {
        const marker = L.marker([country.lat, country.lng])
            .bindPopup(`
                <div class="route-popup">
                    <h3>${country.flag || ''} ${country.name}</h3>
                    <p>Orden de visita: ${orderIndex + 1}</p>
                    ${orderIndex === 0 ? '<p style="margin:4px 0 0 0;"><strong>País de partida</strong></p>' : ''}
                </div>
            `).addTo(map);
        if (orderIndex === 0) {
            marker.bindTooltip('País de partida', { permanent: true, direction: 'top', offset: [0, -10], className: 'start-tooltip' }).openTooltip();
        }
        markers.push(marker);
    });

    const bounds = L.latLngBounds(coords);
    map.fitBounds(bounds.pad(0.1));
}

function drawCycleOnMap(orderOrCycle) {
    const order = Array.isArray(orderOrCycle) ? orderOrCycle : (orderOrCycle.order || []);
    if (!order || !order.length) return;

    routeLayer.clearLayers();
    arrowsLayer.clearLayers();

    const routeKeys = resolveRouteKeysFromIndices(order);
    if (!routeKeys.length) return;

    const coords = [];
    routeKeys.forEach(key => {
        const info = getCountryRenderData(key);
        if (info) {
            coords.push([info.lat, info.lng]);
        }
    });

    if (!coords.length) return;

    const line = L.polyline(coords, { color: '#e74c3c', weight: 3, opacity: 0.95 }).addTo(routeLayer);
    if (L.polylineDecorator) {
        const decorator = L.polylineDecorator(line, {
            patterns: [
                { offset: 20, repeat: 70, symbol: L.Symbol.arrowHead({ pixelSize: 10, pathOptions: { fillOpacity: 1, weight: 0, color: '#e74c3c' } }) }
            ]
        });
        decorator.addTo(arrowsLayer);
    }

    const bounds = L.latLngBounds(coords);
    map.fitBounds(bounds.pad(0.1));
}

// Smooth scrolling para enlaces internos
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        e.preventDefault();
        const target = document.querySelector(this.getAttribute('href'));
        if (target) {
            target.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });
        }
    });
});

// Navbar scroll effect
window.addEventListener('scroll', () => {
    const navbar = document.querySelector('.navbar');
    navbar.style.background = window.scrollY > 50 ? 'rgba(255, 255, 255, 0.98)' : 'rgba(255, 255, 255, 0.95)';
});
