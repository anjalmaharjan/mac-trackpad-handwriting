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
let lastSignatureData = null;  // NEW: Store signature for quick re-use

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

    // FULL TOOLBAR with Apply Signature!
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
        <button class="draw-action signature" title="Mac‑Style Signature Pad">✒️</button>
        <button class="draw-action apply-sig" title="Apply Last Signature">📝</button>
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

    // AIR WRITING MODE
    const airWriteBtn = toolbar.querySelector('.air-write');
    airWriteBtn.addEventListener('click', function () {
        isAirWriting = !isAirWriting;
        airWriteBtn.classList.toggle('active');
        airWriteBtn.title = isAirWriting ? 'Air Writing ON (Hover finger above trackpad!)' : 'Air Writing (Hover Mode)';
        updateCanvasStates(fileSection);
    });

    // MAC‑STYLE SIGNATURE PAD
    const signatureBtn = toolbar.querySelector('.signature');
    signatureBtn.addEventListener('click', () => openSignaturePad(fileSection, toolbar));

    // NEW: Apply Last Signature button
    const applySigBtn = toolbar.querySelector('.apply-sig');
    applySigBtn.addEventListener('click', () => {
        if (!lastSignatureData) {
            alert('👆 Create a signature first using the ✒️ button!');
            return;
        }
        applyStoredSignature(fileSection);
        applySigBtn.style.background = '#4a90e2';
        applySigBtn.style.color = 'white';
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

// === MAC‑STYLE SIGNATURE PAD (Updated) ===
function openSignaturePad(fileSection, toolbar) {
    let existing = fileSection.querySelector('.signature-overlay');
    if (existing) {
        existing.classList.toggle('visible');
        return;
    }

    const overlay = document.createElement('div');
    overlay.className = 'signature-overlay';
    overlay.innerHTML = `
        <div class="signature-box">
            <div class="signature-header">
                <span>✒️ Mac Preview Signature Pad</span>
                <button class="sig-close">✖</button>
            </div>
            <div class="signature-pad-container">
                <canvas class="signature-canvas"></canvas>
                <div class="signature-prompt">Drag finger on trackpad to sign (no press needed!)</div>
            </div>
            <div class="signature-actions">
                <button class="sig-clear">Clear</button>
                <button class="sig-apply">Apply & Save</button>
            </div>
        </div>
    `;
    fileSection.appendChild(overlay);

    const sigCanvas = overlay.querySelector('.signature-canvas');
    const box = overlay.querySelector('.signature-box');
    const rect = box.getBoundingClientRect();
    sigCanvas.width = rect.width - 40;
    sigCanvas.height = 160;

    initMacSignatureDrawing(sigCanvas);

    overlay.querySelector('.sig-close').onclick = () => overlay.classList.remove('visible');
    overlay.querySelector('.sig-clear').onclick = () => {
        const ctx = sigCanvas.getContext('2d');
        ctx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
    };

    // UPDATED: Save signature globally for quick re-use
    overlay.querySelector('.sig-apply').onclick = () => {
        lastSignatureData = sigCanvas.toDataURL('image/png');
        applySignatureToLastPage(fileSection, sigCanvas);
        overlay.classList.remove('visible');

        // Visual feedback on toolbar button
        const applySigBtn = toolbar.querySelector('.apply-sig');
        if (applySigBtn) {
            applySigBtn.style.background = '#4a90e2';
            applySigBtn.style.color = 'white';
            applySigBtn.title = 'Apply Last Signature (Ready!)';
        }
    };

    setTimeout(() => overlay.classList.add('visible'), 10);
}

function initMacSignatureDrawing(canvas) {
    const ctx = canvas.getContext('2d');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#000';

    let isSigDrawing = false;
    let lastSigPoint = { x: 0, y: 0 };

    canvas.addEventListener('pointerenter', () => {
        canvas.style.cursor = 'none';
        canvas.parentElement.querySelector('.signature-prompt').style.opacity = '0';
    });

    canvas.addEventListener('pointermove', (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        let force = 1;
        if (e.webkitForce !== undefined) {
            force = e.webkitForce;
        } else if (e.pressure) {
            force = e.pressure;
        }

        if (force > 0.1 || e.buttons > 0) {
            if (!isSigDrawing) {
                isSigDrawing = true;
                ctx.beginPath();
                ctx.moveTo(x, y);
                lastSigPoint = { x, y };
            } else {
                const width = Math.max(1.2, 4 - force * 8);
                ctx.lineWidth = width;
                ctx.globalAlpha = Math.min(1, force * 1.2);
                ctx.lineTo(x, y);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(x, y);
                lastSigPoint = { x, y };
            }
        }
    });

    canvas.addEventListener('pointerleave', () => {
        isSigDrawing = false;
        canvas.style.cursor = 'default';
    });

    canvas.addEventListener('pointerdown', () => isSigDrawing = true);
    canvas.addEventListener('pointerup', () => isSigDrawing = false);
}

function applySignatureToLastPage(fileSection, sigCanvas) {
    const drawCanvases = fileSection.querySelectorAll('.draw-canvas');
    if (!drawCanvases.length) return;

    const target = drawCanvases[drawCanvases.length - 1];
    const ctx = target.getContext('2d');

    const sigImg = new Image();
    sigImg.onload = () => {
        const scale = 0.6;
        const w = sigImg.width * scale;
        const h = sigImg.height * scale;
        const margin = 30;
        const x = target.width - w - margin;
        const y = target.height - h - margin;
        ctx.drawImage(sigImg, x, y, w, h);
    };
    sigImg.src = sigCanvas.toDataURL('image/png');
}

function applyStoredSignature(fileSection) {
    if (!lastSignatureData) return;

    const drawCanvases = fileSection.querySelectorAll('.draw-canvas');
    if (!drawCanvases.length) return;

    const target = drawCanvases[drawCanvases.length - 1];
    const ctx = target.getContext('2d');

    const sigImg = new Image();
    sigImg.onload = () => {
        const scale = 0.6;
        const w = sigImg.width * scale;
        const h = sigImg.height * scale;
        const margin = 30;
        const x = target.width - w - margin;
        const y = target.height - h - margin;
        ctx.drawImage(sigImg, x, y, w, h);
    };
    sigImg.src = lastSignatureData;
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



// === ORIGINAL DRAWING SYSTEM ===
function initDrawing(canvas) {
    canvas.addEventListener('pointerenter', onPointerEnter);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);
    // Removed pointerdown/up - hover-only now
}

let drawingActive = false;  // NEW: Per-session drawing state

function onPointerEnter(e) {
    if (!isDrawingEnabled || isAirWriting) return;
    currentDrawCanvas = e.target;
    canvasCtx = currentDrawCanvas.getContext('2d');
    canvasCtx.lineCap = 'round';
    canvasCtx.lineJoin = 'round';
    currentDrawCanvas.style.cursor = 'none';  // Mac Preview feel [web:17]
    drawingActive = true;  // START DETECTING
    const rect = currentDrawCanvas.getBoundingClientRect();
    lastX = e.clientX - rect.left;
    lastY = e.clientY - rect.top;
}

function onPointerMove(e) {
    if (!isDrawingEnabled || !currentDrawCanvas || !drawingActive) return;
    e.preventDefault();
    const rect = currentDrawCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Pressure like signature pad [web:13]
    let force = 1;
    if (e.webkitForce !== undefined) force = e.webkitForce;
    else if (e.pressure) force = e.pressure;

    // Draw if pressure or button (starts/stops naturally)
    if (force > 0.1 || e.buttons > 0) {
        drawPressStroke(x, y, force);
    }
}

function onPointerLeave(e) {
    drawingActive = false;  // STOP DETECTING
    currentDrawCanvas = null;
    canvasCtx = null;
    if (currentDrawCanvas) currentDrawCanvas.style.cursor = 'default';
}

function startDrawing(e) {
    if (!isDrawingEnabled || isAirWriting) return;

    e.preventDefault();
    isDrawing = true;
    currentDrawCanvas = e.target;
    canvasCtx = currentDrawCanvas.getContext('2d');


    const rect = currentDrawCanvas.getBoundingClientRect();
    lastX = e.clientX - rect.left;
    lastY = e.clientY - rect.top;
}

function stopDrawing() {
    isDrawing = false;
    currentDrawCanvas = null;
    canvasCtx = null;
}

function drawPressStroke(x, y, pressure) {
    if (!canvasCtx) return;

    const color = currentTool === 'highlighter' ? 'rgba(255, 255, 0, 0.5)' : '#000';
    const width = currentTool === 'highlighter' ? 20 : Math.max(1.5, 4 * pressure);
    const alpha = currentTool === 'highlighter' ? 0.5 : Math.min(1, pressure * 1.2);

    canvasCtx.strokeStyle = color;
    canvasCtx.lineWidth = width;
    canvasCtx.globalAlpha = alpha;

    if (currentTool === 'eraser') {
        canvasCtx.globalCompositeOperation = 'destination-out';
        canvasCtx.lineWidth = 20;
    } else {
        canvasCtx.globalCompositeOperation = 'source-over';
    }

    canvasCtx.beginPath();
    canvasCtx.moveTo(lastX, lastY);
    canvasCtx.lineTo(x, y);
    canvasCtx.stroke();
    lastX = x;
    lastY = y;
}

function drawAirStroke(x, y, pressure) {
    if (!canvasCtx) return;

    const color = currentTool === 'highlighter' ? 'rgba(255, 255, 0, 0.5)' : '#000';
    const width = currentTool === 'highlighter' ? 20 : Math.max(1.5, 4 * pressure);
    const alpha = currentTool === 'highlighter' ? 0.5 : Math.min(1, pressure * 1.2);



    canvasCtx.clearRect(0, 0, currentDrawCanvas.width, currentDrawCanvas.height);
    canvasCtx.strokeStyle = color;
    canvasCtx.lineWidth = width;
    canvasCtx.globalAlpha = alpha;
    canvasCtx.beginPath();
    canvasCtx.moveTo(lastX, lastY);
    canvasCtx.lineTo(x, y);
    canvasCtx.stroke();
}

function clearAllDrawings(fileSection) {
    fileSection.querySelectorAll('.draw-canvas').forEach(canvas => {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    });
}

function saveDrawings(fileSection) {
    const data = [];
    fileSection.querySelectorAll('.page-container').forEach((container, index) => {
        const drawCanvas = container.querySelector('.draw-canvas');
        if (drawCanvas) {
            const imgData = drawCanvas.toDataURL('image/png');
            data.push({ page: index + 1, drawing: imgData });
        }
    });
    console.log('Saved Drawings Data:', data);
    alert('✅ Drawings data saved to console (see DevTools)');
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    else if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    else if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + ' MB';
    else return (bytes / 1073741824).toFixed(1) + ' GB';
}

function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, function (m) { return map[m]; });
}
