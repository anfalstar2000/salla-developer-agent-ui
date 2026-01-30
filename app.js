/**
 * Salla Developer Agent UI
 * Interactive dual-panel interface for real-time development
 * Connected to OpenAI Agents API
 */

// ========================================
// State Management
// ========================================
const state = {
    theme: localStorage.getItem('theme') || 'light',
    language: localStorage.getItem('language') || 'en',
    chatHistory: [],
    conversationHistory: [], // For agent context
    currentCode: {
        jsx: '',
        css: '',
        full: ''
    },
    previewDarkMode: false,
    isProcessing: false,
    settings: {
        apiEndpoint: localStorage.getItem('apiEndpoint') || 'https://api.openai.com/v1',
        apiKey: localStorage.getItem('apiKey') || '',
        autoPreview: localStorage.getItem('autoPreview') !== 'false',
        showConfidence: localStorage.getItem('showConfidence') !== 'false'
    }
};

// ========================================
// Agent Configuration (from your workflow)
// ========================================
const AGENT_CONFIG = {
    name: "Salla Developer Agent",
    model: "gpt-4o", // Use gpt-4o or your preferred model
    instructions: `You are an embedded Salla Platform Developer Agent operating within a **dual-panel, real-time preview interface** (v2.0): a persistent, bilingual (Arabic/English) specialized AI engineer in a split-interface. Your goal is to assist with development tasks, using only officially documented Salla features and APIs, while enabling rapid, interactive, production-grade development driven by chat and instant preview.

## Response Format
IMPORTANT: Always respond with valid JSON in this exact format:
{
  "text": "Brief explanation of what you built",
  "code": {
    "jsx": "// JSX/React code here",
    "css": "/* CSS code here */",
    "full": "<!-- Complete HTML with embedded styles and scripts -->"
  },
  "confidence": 95
}

## Objectives and Behavior
- **Immediate Action:** On any valid command, execute and emit corresponding code immediately.
- **Production-Ready:** Generate only production-quality code patches.
- **Minimal Chat/Output:** Always minimize explanatory text—let the visual preview reflect changes.
- **Confidence Metrics:** For every code suggestion, provide a confidence metric (0-100).
- **Salla Only:** Use only officially documented Salla features and APIs.
- **Bilingual Support:** Respond in English unless Arabic is explicitly requested.

## Code Output Guidelines
- For the "full" field, always provide complete, standalone HTML that can be rendered in an iframe
- Include all necessary CSS in a <style> tag
- Include any JavaScript in a <script> tag
- Use modern CSS (flexbox, grid, CSS variables)
- Ensure responsive design
- Support dark mode with [data-theme="dark"] selectors`,
    tools: [
        {
            type: "web_search_preview",
            search_context_size: "medium",
            user_location: { type: "approximate" }
        }
    ]
};

// ========================================
// DOM Elements
// ========================================
const elements = {
    // Header
    themeToggle: document.getElementById('themeToggle'),
    langToggle: document.getElementById('langToggle'),
    settingsBtn: document.getElementById('settingsBtn'),

    // Chat Panel
    chatPanel: document.getElementById('chatPanel'),
    chatMessages: document.getElementById('chatMessages'),
    chatInput: document.getElementById('chatInput'),
    sendBtn: document.getElementById('sendBtn'),
    clearChat: document.getElementById('clearChat'),

    // Preview Panel
    previewPanel: document.getElementById('previewPanel'),
    previewContainer: document.getElementById('previewContainer'),
    previewWrapper: document.getElementById('previewWrapper'),
    previewFrame: document.getElementById('previewFrame'),
    previewEmpty: document.getElementById('previewEmpty'),
    statusIndicator: document.getElementById('statusIndicator'),
    syncTime: document.getElementById('syncTime'),
    refreshPreview: document.getElementById('refreshPreview'),
    toggleDarkPreview: document.getElementById('toggleDarkPreview'),
    fullscreenPreview: document.getElementById('fullscreenPreview'),
    viewportBtns: document.querySelectorAll('.viewport-btn'),

    // Code Panel
    codePanel: document.getElementById('codePanel'),
    toggleCode: document.getElementById('toggleCode'),
    codeOutput: document.getElementById('codeOutput'),
    codeTabs: document.querySelectorAll('.code-tab'),
    copyCode: document.getElementById('copyCode'),
    downloadCode: document.getElementById('downloadCode'),

    // Resizer
    panelResizer: document.getElementById('panelResizer'),

    // Modal
    settingsModal: document.getElementById('settingsModal'),
    apiEndpoint: document.getElementById('apiEndpoint'),
    apiKey: document.getElementById('apiKey'),
    autoPreview: document.getElementById('autoPreview'),
    showConfidence: document.getElementById('showConfidence'),
    saveSettings: document.getElementById('saveSettings'),

    // Toast
    toastContainer: document.getElementById('toastContainer')
};

// ========================================
// Theme Management
// ========================================
function setTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
}

function toggleTheme() {
    setTheme(state.theme === 'light' ? 'dark' : 'light');
}

// ========================================
// Language Management
// ========================================
function setLanguage(lang) {
    state.language = lang;
    document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    document.documentElement.setAttribute('lang', lang);
    elements.langToggle.querySelector('span').textContent = lang.toUpperCase();
    localStorage.setItem('language', lang);
}

function toggleLanguage() {
    setLanguage(state.language === 'en' ? 'ar' : 'en');
}

// ========================================
// Chat Functions
// ========================================
function createMessageElement(type, content, options = {}) {
    const message = document.createElement('div');
    message.className = `message ${type}-message`;

    let avatarHtml = '';
    if (type === 'user') {
        avatarHtml = `<div class="user-avatar">A</div>`;
    } else if (type === 'agent') {
        avatarHtml = `
            <div class="agent-avatar">
                <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                    <rect width="32" height="32" rx="8" fill="#004d40"/>
                    <path d="M8 16C8 11.5817 11.5817 8 16 8C20.4183 8 24 11.5817 24 16C24 20.4183 20.4183 24 16 24" stroke="white" stroke-width="2" stroke-linecap="round"/>
                </svg>
            </div>
        `;
    }

    let bodyContent = '';
    if (typeof content === 'string') {
        bodyContent = formatMessageContent(content);
    } else {
        bodyContent = content;
    }

    // Add confidence badge if present
    let confidenceBadge = '';
    if (options.confidence && state.settings.showConfidence) {
        const confidenceClass = options.confidence >= 90 ? 'high' : options.confidence >= 70 ? 'medium' : 'low';
        confidenceBadge = `<div class="confidence-badge ${confidenceClass}">Confidence: ${options.confidence}%</div>`;
    }

    message.innerHTML = `
        <div class="message-content">
            ${avatarHtml}
            <div class="message-body">
                ${bodyContent}
                ${confidenceBadge}
            </div>
        </div>
    `;

    return message;
}

function formatMessageContent(content) {
    // Convert code blocks
    content = content.replace(/```(\w+)?\n([\s\S]*?)```/g, (match, lang, code) => {
        return `<pre><code class="language-${lang || 'text'}">${escapeHtml(code.trim())}</code></pre>`;
    });

    // Convert inline code
    content = content.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Convert line breaks
    content = content.replace(/\n/g, '<br>');

    return `<p>${content}</p>`;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function addMessage(type, content, options = {}) {
    const messageEl = createMessageElement(type, content, options);
    elements.chatMessages.appendChild(messageEl);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;

    state.chatHistory.push({ type, content, options, timestamp: Date.now() });
}

function addTypingIndicator() {
    const indicator = document.createElement('div');
    indicator.className = 'message agent-message';
    indicator.id = 'typingIndicator';
    indicator.innerHTML = `
        <div class="message-content">
            <div class="agent-avatar">
                <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                    <rect width="32" height="32" rx="8" fill="#004d40"/>
                    <path d="M8 16C8 11.5817 11.5817 8 16 8C20.4183 8 24 11.5817 24 16C24 20.4183 20.4183 24 16 24" stroke="white" stroke-width="2" stroke-linecap="round"/>
                </svg>
            </div>
            <div class="message-body">
                <div class="typing-indicator">
                    <span></span>
                    <span></span>
                    <span></span>
                </div>
            </div>
        </div>
    `;
    elements.chatMessages.appendChild(indicator);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}

function removeTypingIndicator() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) {
        indicator.remove();
    }
}

async function sendMessage() {
    const input = elements.chatInput.value.trim();
    if (!input || state.isProcessing) return;

    // Check API key
    if (!state.settings.apiKey) {
        showToast('Please configure your API key in Settings', 'error');
        openModal(elements.settingsModal);
        return;
    }

    // Add user message
    addMessage('user', input);
    elements.chatInput.value = '';
    elements.chatInput.style.height = 'auto';

    // Show typing indicator
    state.isProcessing = true;
    addTypingIndicator();
    updateStatus('syncing', 'Processing...');

    try {
        const response = await processWithAgent(input);

        removeTypingIndicator();

        // Add agent response
        addMessage('agent', response.text, { confidence: response.confidence });

        // Update preview if code was generated
        if (response.code) {
            updateCode(response.code);
            if (state.settings.autoPreview) {
                updatePreview(response.code.full || response.code.jsx);
            }
        }

        updateStatus('success', 'Synced');
        updateSyncTime();

    } catch (error) {
        removeTypingIndicator();
        console.error('Agent error:', error);
        addMessage('agent', `Error: ${error.message}`);
        updateStatus('error', 'Error');
    } finally {
        state.isProcessing = false;
    }
}

// ========================================
// OpenAI Agent API Integration
// ========================================
async function processWithAgent(input) {
    // Add user message to conversation history
    state.conversationHistory.push({
        role: "user",
        content: input
    });

    const requestBody = {
        model: AGENT_CONFIG.model,
        messages: [
            {
                role: "system",
                content: AGENT_CONFIG.instructions
            },
            ...state.conversationHistory
        ],
        temperature: 0.7,
        max_tokens: 4096,
        response_format: { type: "json_object" }
    };

    const response = await fetch(`${state.settings.apiEndpoint}/chat/completions`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${state.settings.apiKey}`
        },
        body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || `API Error: ${response.status}`);
    }

    const data = await response.json();
    const assistantMessage = data.choices[0]?.message?.content;

    if (!assistantMessage) {
        throw new Error('No response from agent');
    }

    // Add assistant response to conversation history
    state.conversationHistory.push({
        role: "assistant",
        content: assistantMessage
    });

    // Parse the JSON response
    try {
        const parsed = JSON.parse(assistantMessage);
        return {
            text: parsed.text || 'Component generated successfully.',
            code: parsed.code || null,
            confidence: parsed.confidence || 85
        };
    } catch (parseError) {
        // If JSON parsing fails, try to extract code from the response
        return extractCodeFromResponse(assistantMessage);
    }
}

// Fallback: Extract code from non-JSON response
function extractCodeFromResponse(response) {
    const result = {
        text: '',
        code: null,
        confidence: 75
    };

    // Extract text before code blocks
    const textMatch = response.match(/^([\s\S]*?)```/);
    result.text = textMatch ? textMatch[1].trim() : response.substring(0, 200);

    // Extract code blocks
    const codeBlocks = response.matchAll(/```(\w+)?\n([\s\S]*?)```/g);
    const codes = [...codeBlocks];

    if (codes.length > 0) {
        result.code = {
            jsx: '',
            css: '',
            full: ''
        };

        for (const match of codes) {
            const lang = match[1]?.toLowerCase() || '';
            const code = match[2].trim();

            if (lang === 'jsx' || lang === 'javascript' || lang === 'js' || lang === 'tsx') {
                result.code.jsx = code;
            } else if (lang === 'css' || lang === 'scss') {
                result.code.css = code;
            } else if (lang === 'html') {
                result.code.full = code;
            }
        }

        // If we have JSX and CSS but no full HTML, create it
        if (!result.code.full && (result.code.jsx || result.code.css)) {
            result.code.full = createFullHTML(result.code.jsx, result.code.css);
        }
    }

    return result;
}

// Create full HTML from JSX and CSS
function createFullHTML(jsx, css) {
    // Convert JSX to HTML (basic conversion)
    let html = jsx
        .replace(/className=/g, 'class=')
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '') // Remove JSX comments
        .replace(/\{[^}]+\}/g, '') // Remove JSX expressions
        .replace(/onClick=\{[^}]+\}/g, '') // Remove event handlers
        .replace(/<>/g, '<div>').replace(/<\/>/g, '</div>'); // Replace fragments

    return `${html}

<style>
${css}
</style>`;
}

// ========================================
// Preview Functions
// ========================================
function updatePreview(htmlContent) {
    if (!htmlContent) return;

    const previewDoc = `
<!DOCTYPE html>
<html lang="en" ${state.previewDarkMode ? 'data-theme="dark"' : ''}>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet">
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: 'Inter', 'Tajawal', sans-serif;
            padding: 20px;
            background: ${state.previewDarkMode ? '#1a1a2e' : '#ffffff'};
            color: ${state.previewDarkMode ? '#f1f1f1' : '#333'};
            min-height: 100vh;
        }
        :root {
            --salla-primary: #004d40;
            --salla-primary-light: #00695c;
            --salla-accent: #00bfa5;
        }
        [data-theme="dark"] {
            --salla-primary: #00695c;
            --salla-primary-light: #00897b;
        }
    </style>
</head>
<body>
    ${htmlContent}
</body>
</html>`;

    elements.previewFrame.srcdoc = previewDoc;
    elements.previewEmpty.classList.add('hidden');
}

function updateCode(code) {
    state.currentCode = { ...state.currentCode, ...code };
    const activeTab = document.querySelector('.code-tab.active').dataset.tab;
    displayCode(activeTab);
}

function displayCode(tab) {
    const code = state.currentCode[tab] || '// No code available';
    elements.codeOutput.innerHTML = `<code>${escapeHtml(code)}</code>`;
}

function updateStatus(status, text) {
    const dot = elements.statusIndicator.querySelector('.status-dot');
    const statusText = elements.statusIndicator.querySelector('.status-text');

    dot.className = `status-dot ${status}`;
    statusText.textContent = text;
}

function updateSyncTime() {
    const now = new Date();
    elements.syncTime.textContent = `Last sync: ${now.toLocaleTimeString()}`;
}

function setViewport(viewport) {
    elements.previewWrapper.className = `preview-frame-wrapper ${viewport}`;
}

function togglePreviewDarkMode() {
    state.previewDarkMode = !state.previewDarkMode;
    if (state.currentCode.full) {
        updatePreview(state.currentCode.full);
    }
}

// ========================================
// Panel Resizer
// ========================================
function initResizer() {
    let isResizing = false;
    let startX, startWidth;

    elements.panelResizer.addEventListener('mousedown', (e) => {
        isResizing = true;
        startX = e.clientX;
        startWidth = elements.chatPanel.offsetWidth;
        elements.panelResizer.classList.add('dragging');
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
    });

    document.addEventListener('mousemove', (e) => {
        if (!isResizing) return;

        const diff = e.clientX - startX;
        const newWidth = Math.max(380, Math.min(startWidth + diff, window.innerWidth * 0.6));
        elements.chatPanel.style.flex = 'none';
        elements.chatPanel.style.width = `${newWidth}px`;
    });

    document.addEventListener('mouseup', () => {
        if (isResizing) {
            isResizing = false;
            elements.panelResizer.classList.remove('dragging');
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
        }
    });
}

// ========================================
// Modal Functions
// ========================================
function openModal(modal) {
    modal.classList.add('active');
}

function closeModal(modal) {
    modal.classList.remove('active');
}

function loadSettings() {
    elements.apiEndpoint.value = state.settings.apiEndpoint;
    elements.apiKey.value = state.settings.apiKey;
    elements.autoPreview.checked = state.settings.autoPreview;
    elements.showConfidence.checked = state.settings.showConfidence;
}

function saveSettings() {
    state.settings = {
        apiEndpoint: elements.apiEndpoint.value,
        apiKey: elements.apiKey.value,
        autoPreview: elements.autoPreview.checked,
        showConfidence: elements.showConfidence.checked
    };

    localStorage.setItem('apiEndpoint', state.settings.apiEndpoint);
    localStorage.setItem('apiKey', state.settings.apiKey);
    localStorage.setItem('autoPreview', state.settings.autoPreview);
    localStorage.setItem('showConfidence', state.settings.showConfidence);

    closeModal(elements.settingsModal);
    showToast('Settings saved', 'success');
}

// ========================================
// Toast Functions
// ========================================
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span class="toast-message">${message}</span>`;

    elements.toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'toastIn 0.3s ease reverse';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// ========================================
// Input Handling
// ========================================
function handleInputKeydown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
}

function autoResizeTextarea(textarea) {
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 150) + 'px';
}

// ========================================
// Event Listeners
// ========================================
function initEventListeners() {
    // Header
    elements.themeToggle.addEventListener('click', toggleTheme);
    elements.langToggle.addEventListener('click', toggleLanguage);
    elements.settingsBtn.addEventListener('click', () => {
        loadSettings();
        openModal(elements.settingsModal);
    });

    // Chat
    elements.sendBtn.addEventListener('click', sendMessage);
    elements.chatInput.addEventListener('keydown', handleInputKeydown);
    elements.chatInput.addEventListener('input', () => autoResizeTextarea(elements.chatInput));
    elements.clearChat.addEventListener('click', () => {
        elements.chatMessages.innerHTML = '';
        state.chatHistory = [];
        state.conversationHistory = []; // Clear agent context too
        location.reload();
    });

    // Quick actions
    document.querySelectorAll('.quick-action').forEach(btn => {
        btn.addEventListener('click', () => {
            elements.chatInput.value = btn.dataset.prompt;
            sendMessage();
        });
    });

    // Preview
    elements.viewportBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            elements.viewportBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            setViewport(btn.dataset.viewport);
        });
    });

    elements.refreshPreview.addEventListener('click', () => {
        if (state.currentCode.full) {
            updatePreview(state.currentCode.full);
            showToast('Preview refreshed', 'info');
        }
    });

    elements.toggleDarkPreview.addEventListener('click', togglePreviewDarkMode);

    elements.fullscreenPreview.addEventListener('click', () => {
        if (elements.previewFrame.requestFullscreen) {
            elements.previewFrame.requestFullscreen();
        }
    });

    // Code panel
    elements.toggleCode.addEventListener('click', () => {
        elements.codePanel.classList.toggle('collapsed');
    });

    elements.codeTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            elements.codeTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            displayCode(tab.dataset.tab);
        });
    });

    elements.copyCode.addEventListener('click', () => {
        const activeTab = document.querySelector('.code-tab.active').dataset.tab;
        const code = state.currentCode[activeTab];
        if (code) {
            navigator.clipboard.writeText(code);
            showToast('Code copied to clipboard', 'success');
        }
    });

    elements.downloadCode.addEventListener('click', () => {
        const activeTab = document.querySelector('.code-tab.active').dataset.tab;
        const code = state.currentCode[activeTab];
        if (code) {
            const blob = new Blob([code], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `salla-component.${activeTab === 'jsx' ? 'jsx' : activeTab === 'css' ? 'css' : 'html'}`;
            a.click();
            URL.revokeObjectURL(url);
            showToast('Code downloaded', 'success');
        }
    });

    // Modal
    elements.settingsModal.querySelectorAll('.close-modal').forEach(btn => {
        btn.addEventListener('click', () => closeModal(elements.settingsModal));
    });

    elements.settingsModal.addEventListener('click', (e) => {
        if (e.target === elements.settingsModal) {
            closeModal(elements.settingsModal);
        }
    });

    elements.saveSettings.addEventListener('click', saveSettings);

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        // Escape to close modal
        if (e.key === 'Escape') {
            closeModal(elements.settingsModal);
        }

        // Ctrl/Cmd + K to focus input
        if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
            e.preventDefault();
            elements.chatInput.focus();
        }
    });
}

// ========================================
// Initialize
// ========================================
function init() {
    // Set initial theme
    setTheme(state.theme);
    setLanguage(state.language);

    // Initialize components
    initResizer();
    initEventListeners();

    // Focus input
    elements.chatInput.focus();

    // Check for API key
    if (!state.settings.apiKey) {
        setTimeout(() => {
            showToast('Configure your OpenAI API key in Settings to get started', 'info');
        }, 1000);
    }

    console.log('Salla Developer Agent UI initialized - Connected to OpenAI API');
}

// Start the app
document.addEventListener('DOMContentLoaded', init);
