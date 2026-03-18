const PDF_TYPE = "application/pdf";
const TXT_TYPE = "text/plain";

// Drawing state
let isDrawingEnabled = false;
let isDrawing = false;
let isAirWriting = false;
let currentDrawCanvas = null;
let canvasCtx = null;
let currentTool = 'pen';
let lastX = 0, lastY = 0;

document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('files').addEventListener('change', handleFileSelect, false);
});

function handleFileSelect(evt) {
    var files = evt.target.files;
    showFileInfo(files);
    document.getElementById('container').innerHTML = '';

    for (var i = 0, f; f = files[i]; i++) {
        createFileSection(files[i], i);
    }
}

function handleFileSelectFromButton() {
    document.getElementById('files').click();
}

function showFileInfo(files) {
    const fileInfo = document.getElementById('fileInfo');
    fileInfo.innerHTML = files.length === 0 ? '' : `📁 Processing ${files.length} file(s)...`;
}

function createFileSection(file, index) {
    const container = document.getElementById('container');
    const fileSection = document.createElement('div');
    fileSection.className = 'file-section';
    fileSection.id = `file-${index}`;

    // ENHANCED TOOLBAR with Air Writing
    const toolbar = document.createElement('div');
    toolbar.className = 'drawing-toolbar';
    toolbar.innerHTML = `
        <button class="draw-toggle" id="toggle-${index}" title="Toggle Drawing">✍️ ${isDrawingEnabled ? 'ON' : 'OFF'}</button>
        <div class="tools-group">
            <button class="draw-tool pen active" data-tool="pen" title="Pen (Pressure Sensitive)">🖋️</button>
            <button class="draw-tool highlighter" data-tool="highlighter" title="Highlighter">✨</button>
            <button class="draw-tool eraser" data-tool="eraser" title="Eraser">🗑️</button>
        </div>
        <button class="draw-action air-write" title="Air Writing (Hover Mode)">✋</button>
        <button class="draw-action clear" title="Clear All">🧹</button>
        <button class="draw-action save" title="Save Annotated PDF Data">💾</button>
    `;
    fileSection.appendChild(toolbar);

    const fileHeader = document.createElement('div');
    fileHeader.className = 'file-header';
    fileHeader.innerHTML = `📄 ${file.name}`;

    const sizeSpan = document.createElement('span');
    sizeSpan.textContent = `(${formatFileSize(file.size)})`;
    fileHeader.appendChild(sizeSpan);

    fileSection.appendChild(fileHeader);
    container.appendChild(fileSection);

    // Toggle Drawing functionality
    const toggleBtn = document.getElementById(`toggle-${index}`);
    toggleBtn.addEventListener('click', function () {
        isDrawingEnabled = !isDrawingEnabled;
        toggleBtn.innerHTML = `✍️ ${isDrawingEnabled ? 'ON' : 'OFF'}`;
        toggleBtn.classList.toggle('active');

        const toolsGroup = toolbar.querySelector('.tools-group');
        toolsGroup.style.opacity = isDrawingEnabled ? '1' : '0.4';
        toolsGroup.style.pointerEvents = isDrawingEnabled ? 'auto' : 'none';

        updateCanvasStates(fileSection);
    });

    // Tool selection
    toolbar.querySelectorAll('.draw-tool').forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (!isDrawingEnabled) return;
            toolbar.querySelector('.draw-tool.active')?.classList.remove('active');
            e.target.classList.add('active');
            currentTool = e.target.dataset.tool;
        });
    });

    // AIR WRITING MODE - NEW!
    const airWriteBtn = toolbar.querySelector('.air-write');
    airWriteBtn.addEventListener('click', function () {
        isAirWriting = !isAirWriting;
        airWriteBtn.classList.toggle('active');
        airWriteBtn.title = isAirWriting ? 'Air Writing ON (Hover finger above trackpad!)' : 'Air Writing (Hover Mode)';
        updateCanvasStates(fileSection);
    });

    // Clear + Save
    toolbar.querySelector('.clear').addEventListener('click', () => clearAllDrawings(fileSection));
    toolbar.querySelector('.save').addEventListener('click', () => saveDrawings(fileSection));

    const fileType = file.type;
    if (fileType === PDF_TYPE) {
        handlePDFFile(file, fileSection);
    } else if (fileType === TXT_TYPE || !fileType) {
        handleTxtFile(file, fileSection);
    } else {
        fileSection.innerHTML += `<p style="color:red;">❌ Unsupported: ${fileType}</p>`;
    }
}

function updateCanvasStates(fileSection) {
    const canvases = fileSection.querySelectorAll('.draw-canvas');
    canvases.forEach(canvas => {
        canvas.style.pointerEvents = isDrawingEnabled ? 'auto' : 'none';
        canvas.style.touchAction = 'none';

        if (isAirWriting) {
            canvas.style.cursor = 'grab';
        } else if (isDrawingEnabled) {
            canvas.style.cursor = 'crosshair';
        } else {
            canvas.style.cursor = 'default';
        }
    });
}

function handleTxtFile(file, fileSection) {
    var reader = new FileReader();
    reader.onload = function () {
        const contentDiv = document.createElement('div');
        contentDiv.className = 'text-content';
        contentDiv.innerHTML = `<strong>📄 ${file.name}:</strong><br>${escapeHtml(reader.result)}`;
        fileSection.appendChild(contentDiv);
    };
    reader.readAsText(file);
}

async function handlePDFFile(file, fileSection) {
    try {
        const loadingDiv = document.createElement('div');
        loadingDiv.className = 'loading';
        loadingDiv.textContent = '⏳ Loading PDF...';
        fileSection.appendChild(loadingDiv);

        var reader = new FileReader();
        reader.onload = async function () {
            var typedarray = new Uint8Array(this.result);
            var pdf = await pdfjsLib.getDocument(typedarray).promise;

            const numPages = pdf.numPages;
            const header = fileSection.querySelector('.file-header');
            const pageCount = document.createElement('span');
            pageCount.className = 'page-count';
            pageCount.textContent = `${numPages} pages`;
            header.appendChild(pageCount);

            fileSection.removeChild(loadingDiv);

            const pagesContainer = document.createElement('div');
            pagesContainer.className = 'pdf-pages';
            fileSection.appendChild(pagesContainer);

            for (let pageNum = 1; pageNum <= numPages; pageNum++) {
                const page = await pdf.getPage(pageNum);
                const scale = 1.2;
                const viewport = page.getViewport({ scale: scale });

                const pageContainer = document.createElement('div');
                pageContainer.className = 'page-container';
                pageContainer.style.position = 'relative';
                pageContainer.style.marginBottom = '20px';

                const pdfCanvas = document.createElement('canvas');
                pdfCanvas.className = 'pdf-canvas';
                pdfCanvas.height = viewport.height;
                pdfCanvas.width = viewport.width;

                const renderContext = {
                    canvasContext: pdfCanvas.getContext('2d'),
                    viewport: viewport
                };
                await page.render(renderContext).promise;

                const drawCanvas = document.createElement('canvas');
                drawCanvas.className = 'draw-canvas';
                drawCanvas.height = viewport.height;
                drawCanvas.width = viewport.width;
                drawCanvas.style.position = 'absolute';
                drawCanvas.style.top = '0';
                drawCanvas.style.left = '0';
                drawCanvas.style.zIndex = '10';
                drawCanvas.style.touchAction = 'none';

                initDrawing(drawCanvas);

                const pageLabel = document.createElement('div');
                pageLabel.className = 'page-label';
                pageLabel.textContent = `📄 Page ${pageNum}`;

                pageContainer.appendChild(pdfCanvas);
                pageContainer.appendChild(drawCanvas);
                pagesContainer.appendChild(pageLabel);
                pagesContainer.appendChild(pageContainer);
            }
        };
        reader.readAsArrayBuffer(file);
    } catch (error) {
        console.error('PDF error:', error);
        fileSection.innerHTML += '<p style="color:red;">❌ PDF Error</p>';
    }
}

// === FULLY ENHANCED DRAWING SYSTEM ===
function initDrawing(canvas) {
    canvas.addEventListener('pointerenter', onPointerEnter);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('pointerdown', startDrawing);
    canvas.addEventListener('pointerup', stopDrawing);
}

function onPointerEnter(e) {
    if (!isDrawingEnabled) return;
    currentDrawCanvas = e.target;
    canvasCtx = currentDrawCanvas.getContext('2d');

    if (isAirWriting) {
        e.target.style.cursor = 'grab';
        lastX = e.clientX - currentDrawCanvas.getBoundingClientRect().left;
        lastY = e.clientY - currentDrawCanvas.getBoundingClientRect().top;
    }
}

function onPointerMove(e) {
    if (!isDrawingEnabled || !currentDrawCanvas) return;
    e.preventDefault();

    const rect = currentDrawCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const pressure = e.pressure || 0.5;

    if (isAirWriting) {
        // AIR WRITING: Hover gestures (no press needed!)
        drawAirStroke(x, y, pressure);
    } else if (isDrawing) {
        // PRESS MODE: Traditional drawing
        drawPressStroke(x, y, pressure);
    }
}

function onPointerLeave(e) {
    if (isDrawing) stopDrawing();
    if (isAirWriting) {
        // Clear air preview on leave
        if (canvasCtx) {
            canvasCtx.clearRect(0, 0, currentDrawCanvas.width, currentDrawCanvas.height);
        }
    }
    currentDrawCanvas = null;
    canvasCtx = null;
}

function startDrawing(e) {
    if (!isDrawingEnabled || isAirWriting) return; // Air mode doesn't need press

    e.preventDefault();
    isDrawing = true;
    currentDrawCanvas = e.target;
    canvasCtx = currentDrawCanvas.getContext('2d');

    const rect = currentDrawCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    canvasCtx.beginPath();
    canvasCtx.moveTo(x, y);
    lastX = x;
    lastY = y;
}

function drawPressStroke(x, y, pressure) {
    const smoothX = lastX * 0.6 + x * 0.4;
    const smoothY = lastY * 0.6 + y * 0.4;

    canvasCtx.lineCap = 'round';
    canvasCtx.lineJoin = 'round';
    canvasCtx.lineWidth = getLineWidth(pressure);
    canvasCtx.strokeStyle = getStrokeColor();
    canvasCtx.globalCompositeOperation = currentTool === 'eraser' ? 'destination-out' : 'source-over';

    canvasCtx.lineTo(smoothX, smoothY);
    canvasCtx.stroke();
    canvasCtx.beginPath();
    canvasCtx.moveTo(smoothX, smoothY);

    lastX = smoothX;
    lastY = smoothY;
}

function drawAirStroke(x, y, pressure) {
    const smoothX = lastX * 0.7 + x * 0.3;
    const smoothY = lastY * 0.7 + y * 0.3;

    // FAINT AIR PREVIEW (like Wacom hover)
    canvasCtx.save();
    canvasCtx.globalAlpha = 0.25;
    canvasCtx.strokeStyle = '#666';
    canvasCtx.lineWidth = 3 * pressure;
    canvasCtx.lineCap = 'round';
    canvasCtx.lineJoin = 'round';
    canvasCtx.lineTo(smoothX, smoothY);
    canvasCtx.stroke();
    canvasCtx.restore();

    canvasCtx.beginPath();
    canvasCtx.moveTo(smoothX, smoothY);
    lastX = smoothX;
    lastY = smoothY;
}

function stopDrawing() {
    isDrawing = false;
    currentDrawCanvas = null;
    canvasCtx = null;
    lastX = 0;
    lastY = 0;
}

function getLineWidth(pressure) {
    let baseWidth = 3;
    if (currentTool === 'highlighter') baseWidth = 18;
    if (currentTool === 'eraser') baseWidth = 30;
    return baseWidth * Math.max(0.25, pressure * 1.8);
}

function getStrokeColor() {
    if (currentTool === 'highlighter') return 'rgba(255, 255, 0, 0.4)';
    if (currentTool === 'eraser') return 'rgba(255, 255, 255, 1)';
    return '#000';
}

function clearAllDrawings(fileSection) {
    const drawCanvases = fileSection.querySelectorAll('.draw-canvas');
    drawCanvases.forEach(canvas => {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    });
}

function saveDrawings(fileSection) {
    const drawings = Array.from(fileSection.querySelectorAll('.draw-canvas')).map((canvas, index) => ({
        page: index + 1,
        data: canvas.toDataURL('image/png')
    }));

    const dataStr = JSON.stringify(drawings, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
    const link = document.createElement('a');
    link.href = dataUri;
    link.download = `air-annotated-${Date.now()}.json`;
    link.click();
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function escapeHtml(text) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
    return text.replace(/[&<>"']/g, m => map[m]);
}
