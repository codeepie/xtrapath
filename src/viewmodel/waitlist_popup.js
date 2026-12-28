(function () {
    if (window.XtraWaitlistPopup) return;

    let cachedStats = null;
    let overlayEl = null;

    const FEATURE_COPY = {
        latex: {
            title: 'Cloud LaTeX PDF is in Early Access',
            desc: 'Server-side PDF compilation opens at 100 signups. You can still compile for free using the Local Agent.',
        },
        manim: {
            title: 'Cloud Manim Rendering is in Early Access',
            desc: 'Server-side 1080p Manim rendering opens at 100 signups. You can still render locally for free.',
        },
        mp4: {
            title: 'Cloud MP4 Export is in Early Access',
            desc: 'Server-side 1080p MP4 rendering opens at 100 signups. You can still export locally for free with the Local Agent.',
        },
        ai: {
            title: 'Hosted AI is in Early Access',
            desc: 'Built-in AI drafting opens at 100 signups so we can cover API compute costs sustainably.',
        },
    };

    async function fetchStats() {
        if (cachedStats) return cachedStats;
        try {
            const resp = await fetch('/api/waitlist/stats');
            if (resp.ok) {
                cachedStats = await resp.json();
                return cachedStats;
            }
        } catch (_) {}
        return { count: 0, goal: 100, cloud_render_enabled: false, cloud_ai_enabled: false };
    }

    function ensureStyles() {
        if (document.getElementById('xb-waitlist-popup-styles')) return;
        const style = document.createElement('style');
        style.id = 'xb-waitlist-popup-styles';
        style.textContent = `
            .xwl-overlay {
                position: fixed; inset: 0; z-index: 100000;
                background: rgba(0, 0, 0, 0.72);
                backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
                display: none; align-items: center; justify-content: center; padding: 16px;
            }
            .xwl-overlay.open { display: flex; }
            .xwl-modal {
                width: 100%; max-width: 400px;
                background: linear-gradient(180deg, #181920 0%, #0f1014 100%);
                border: 1px solid rgba(255, 255, 255, 0.12);
                border-radius: 14px; padding: 22px; color: #f3f4f6;
                box-shadow: 0 24px 60px rgba(0, 0, 0, 0.75), inset 0 1px 0 rgba(255, 255, 255, 0.1);
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            .xwl-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
            .xwl-title { margin: 0; font-size: 1.02rem; font-weight: 650; letter-spacing: -0.02em; color: #f9fafb; }
            .xwl-close {
                background: transparent; border: 0; color: #9ca3af; font-size: 1.25rem;
                line-height: 1; cursor: pointer; padding: 2px 4px; border-radius: 6px;
            }
            .xwl-close:hover { color: #fff; background: rgba(255,255,255,0.08); }
            .xwl-desc { margin: 0 0 14px; font-size: 0.82rem; line-height: 1.5; color: #9ca3af; }
            .xwl-prog-row { display: flex; justify-content: space-between; font-size: 0.75rem; color: #9ca3af; margin-bottom: 6px; font-variant-numeric: tabular-nums; }
            .xwl-prog-track { height: 5px; border-radius: 999px; background: rgba(255,255,255,0.08); overflow: hidden; margin-bottom: 16px; }
            .xwl-prog-fill { height: 100%; width: 0%; background: #f3f4f6; border-radius: 999px; transition: width 0.3s ease; }
            .xwl-email {
                width: 100%; height: 39px; padding: 0 11px; margin-bottom: 10px; box-sizing: border-box;
                border-radius: 8px; border: 1px solid rgba(255,255,255,0.12);
                background: #090a0d; color: #f3f4f6; font-size: 0.85rem; outline: none;
            }
            .xwl-email:focus { border-color: rgba(255,255,255,0.3); }
            .xwl-signed-in {
                display: none; align-items: center; justify-content: space-between;
                padding: 9px 11px; margin-bottom: 10px; border-radius: 8px;
                background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.09);
                font-size: 0.78rem; color: #d1d5db;
            }
            .xwl-signed-in button {
                background: none; border: 0; color: #9ca3af; font-size: 0.74rem;
                cursor: pointer; text-decoration: underline; padding: 0;
            }
            .xwl-btn-primary {
                width: 100%; height: 39px; border: 0; border-radius: 8px;
                background: #f3f4f6; color: #090a0d; font-size: 0.85rem; font-weight: 600; cursor: pointer;
            }
            .xwl-btn-primary:hover { background: #fff; }
            .xwl-btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
            .xwl-actions { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; font-size: 0.76rem; }
            .xwl-link { color: #9ca3af; text-decoration: none; background: none; border: 0; padding: 0; cursor: pointer; font-size: 0.76rem; }
            .xwl-link:hover { color: #f3f4f6; }
            .xwl-msg { margin-top: 10px; font-size: 0.78rem; line-height: 1.4; display: none; }
            .xwl-msg.ok { color: #22c55e; display: block; }
            .xwl-msg.err { color: #f87171; display: block; }
        `;
        document.head.appendChild(style);
    }

    function ensureModal() {
        if (overlayEl) return overlayEl;
        ensureStyles();
        overlayEl = document.createElement('div');
        overlayEl.className = 'xwl-overlay';
        overlayEl.id = 'xtraWaitlistPopup';
        overlayEl.innerHTML = `
            <div class="xwl-modal" role="dialog" aria-modal="true" aria-labelledby="xwlTitle">
                <div class="xwl-head">
                    <h3 class="xwl-title" id="xwlTitle">Join Cloud Waitlist</h3>
                    <button type="button" class="xwl-close" id="xwlClose" aria-label="Close">&times;</button>
                </div>
                <p class="xwl-desc" id="xwlDesc"></p>
                <div class="xwl-prog-row">
                    <span id="xwlCountLabel">0 / 100 joined</span>
                    <span id="xwlRemLabel">100 left</span>
                </div>
                <div class="xwl-prog-track"><div class="xwl-prog-fill" id="xwlFill"></div></div>
                <form id="xwlForm">
                    <div class="xwl-signed-in" id="xwlSignedIn">
                        <span id="xwlSignedInText"></span>
                        <button type="button" id="xwlChangeEmail">Change</button>
                    </div>
                    <input type="email" class="xwl-email" id="xwlEmail" placeholder="you@example.com" required autocomplete="email">
                    <button type="submit" class="xwl-btn-primary" id="xwlSubmit">Reserve my spot</button>
                    <div class="xwl-msg" id="xwlMsg" role="status"></div>
                </form>
                <div class="xwl-actions">
                    <button type="button" class="xwl-link" id="xwlLocalBtn">Use Local Agent</button>
                    <a class="xwl-link" href="/views/waitlist.html" target="_blank" rel="noopener">Learn more &rarr;</a>
                </div>
            </div>
        `;
        document.body.appendChild(overlayEl);

        let activeFeature = 'latex';
        let localCallback = null;

        overlayEl.addEventListener('click', (e) => {
            if (e.target === overlayEl) overlayEl.classList.remove('open');
        });
        overlayEl.querySelector('#xwlClose').addEventListener('click', () => overlayEl.classList.remove('open'));
        overlayEl.querySelector('#xwlChangeEmail').addEventListener('click', () => {
            overlayEl.querySelector('#xwlSignedIn').style.display = 'none';
            const input = overlayEl.querySelector('#xwlEmail');
            input.style.display = 'block';
            input.focus();
        });
        overlayEl.querySelector('#xwlLocalBtn').addEventListener('click', () => {
            overlayEl.classList.remove('open');
            if (typeof localCallback === 'function') localCallback();
        });
        overlayEl.querySelector('#xwlForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = overlayEl.querySelector('#xwlSubmit');
            const msg = overlayEl.querySelector('#xwlMsg');
            const email = overlayEl.querySelector('#xwlEmail').value.trim();

            btn.disabled = true;
            btn.textContent = 'Saving...';
            msg.className = 'xwl-msg';
            try {
                const resp = await fetch('/api/waitlist', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, features: [activeFeature], plan_interest: 'paid' }),
                });
                const data = await resp.json();
                if (!resp.ok) throw new Error(data.detail || 'Could not save signup');
                cachedStats = { ...(cachedStats || {}), count: data.count, goal: data.goal };
                setProgress(data.count, data.goal);
                msg.className = 'xwl-msg ok';
                msg.textContent = data.already_joined
                    ? 'Preferences updated. You are already on the list.'
                    : 'Spot reserved. We will email you at launch.';
                btn.textContent = 'Reserved';
            } catch (err) {
                msg.className = 'xwl-msg err';
                msg.textContent = err.message || 'Could not join right now.';
                btn.disabled = false;
                btn.textContent = 'Reserve my spot';
            }
        });

        overlayEl._setState = (feature, onLocal) => {
            activeFeature = feature;
            localCallback = onLocal || null;
            const localBtn = overlayEl.querySelector('#xwlLocalBtn');
            localBtn.style.visibility = typeof onLocal === 'function' ? 'visible' : 'hidden';

            const msg = overlayEl.querySelector('#xwlMsg');
            msg.className = 'xwl-msg';
            msg.textContent = '';
            const btn = overlayEl.querySelector('#xwlSubmit');
            btn.disabled = false;
            btn.textContent = 'Reserve my spot';

            const savedEmail = (localStorage.getItem('userEmail') || '').trim();
            const emailInput = overlayEl.querySelector('#xwlEmail');
            const signedInBox = overlayEl.querySelector('#xwlSignedIn');
            if (savedEmail && savedEmail.includes('@')) {
                emailInput.value = savedEmail;
                emailInput.style.display = 'none';
                overlayEl.querySelector('#xwlSignedInText').textContent = `Signed in as ${savedEmail}`;
                signedInBox.style.display = 'flex';
            } else {
                emailInput.style.display = 'block';
                signedInBox.style.display = 'none';
            }
        };

        return overlayEl;
    }

    function setProgress(count, goal) {
        const g = Math.max(1, Number(goal) || 100);
        const c = Math.max(0, Number(count) || 0);
        const rem = Math.max(0, g - c);
        overlayEl.querySelector('#xwlCountLabel').textContent = `${c} / ${g} joined`;
        overlayEl.querySelector('#xwlRemLabel').textContent = rem === 0 ? 'Threshold reached' : `${rem} left`;
        overlayEl.querySelector('#xwlFill').style.width = `${Math.min(100, (c / g) * 100)}%`;
    }

    async function isLocalAgentOnline() {
        try {
            const ctrl = new AbortController();
            const tid = setTimeout(() => ctrl.abort(), 600);
            const resp = await fetch('http://127.0.0.1:8989/health', { signal: ctrl.signal });
            clearTimeout(tid);
            if (!resp.ok) return false;
            const data = await resp.json().catch(() => ({}));
            return data.backend !== 'server.py';
        } catch (_) {
            return false;
        }
    }

    window.XtraWaitlistPopup = {
        async open(feature = 'latex', options = {}) {
            const stats = await fetchStats();
            if (feature === 'ai' && stats.cloud_ai_enabled) return false;
            if ((feature === 'latex' || feature === 'manim') && stats.cloud_render_enabled) return false;

            const el = ensureModal();
            const copy = FEATURE_COPY[feature] || FEATURE_COPY.latex;
            el.querySelector('#xwlTitle').textContent = copy.title;
            el.querySelector('#xwlDesc').textContent = copy.desc;
            el._setState(feature, options.onLocal);
            setProgress(stats.count, stats.goal);
            el.classList.add('open');
            return true;
        },
        fetchStats,
        isLocalAgentOnline,
    };
})();

