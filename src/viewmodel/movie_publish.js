(function () {
    'use strict';

    let _clientInitPromise = null;

    async function ensureSupabaseClient() {
        if (window.supabaseClient && window.supabaseClient.auth && typeof window.supabaseClient.from === 'function') {
            return window.supabaseClient;
        }
        if (_clientInitPromise) return _clientInitPromise;
        _clientInitPromise = (async () => {
            try {
                const resp = await fetch('/api/config');
                if (!resp.ok) return null;
                const config = await resp.json();
                const sdk = window.supabase || (typeof supabase !== 'undefined' ? supabase : null);
                if (config && config.supabase_url && config.supabase_anon_key && sdk && typeof sdk.createClient === 'function') {
                    window.supabaseClient = sdk.createClient(config.supabase_url, config.supabase_anon_key);
                    return window.supabaseClient;
                }
            } catch (err) {
                console.warn('[MoviePublish] Failed to initialize Supabase client:', err);
            }
            return null;
        })();
        return _clientInitPromise;
    }

    async function getAccessToken() {
        const client = await ensureSupabaseClient();
        if (client?.auth?.getSession) {
            const { data } = await client.auth.getSession();
            return data?.session?.access_token || '';
        }
        return '';
    }

    function captureCanvasThumbnailBlob() {
        return new Promise((resolve) => {
            try {
                const canvas = document.getElementById('movie-canvas');
                if (canvas && canvas.width > 0 && canvas.height > 0 && typeof canvas.toBlob === 'function') {
                    canvas.toBlob((blob) => resolve(blob || null), 'image/png', 0.9);
                    return;
                }
            } catch (_) {}
            resolve(null);
        });
    }

    async function uploadThumbnailToR2(blob) {
        const token = await getAccessToken();
        if (!token || !blob) return '';
        const fd = new FormData();
        fd.append('file', blob, `movie-${Date.now()}.png`);
        const resp = await fetch('/api/media/upload?folder=thumbnails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: fd,
        });
        if (!resp.ok) return '';
        const data = await resp.json().catch(() => ({}));
        return data.url || '';
    }

    function openPublishModal(defaultTitle, sceneCount, onPublish) {
        const existing = document.getElementById('msPublishModal');
        if (existing) existing.remove();

        const wrap = document.createElement('div');
        wrap.id = 'msPublishModal';
        wrap.style.cssText = 'position:fixed;inset:0;z-index:999998;background:rgba(0,0,0,0.78);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;';
        wrap.innerHTML = `
            <div style="width:100%;max-width:440px;background:#111318;border:1px solid rgba(255,255,255,0.12);border-radius:16px;padding:22px;color:#f3f4f6;box-shadow:0 24px 60px rgba(0,0,0,0.75);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                    <h3 style="margin:0;font-size:1.05rem;font-weight:700;">Publish Movie</h3>
                    <button type="button" id="msPubClose" style="background:none;border:0;color:#9ca3af;font-size:1.3rem;cursor:pointer;line-height:1;">&times;</button>
                </div>
                <p style="margin:0 0 16px;font-size:0.78rem;color:#9ca3af;">Publishes ${sceneCount} scene${sceneCount === 1 ? '' : 's'} with full remixable source code and auto-captured preview thumbnail.</p>

                <label style="display:block;font-size:0.78rem;color:#d1d5db;margin-bottom:5px;font-weight:500;">Title</label>
                <input type="text" id="msPubTitle" value="${String(defaultTitle || '').replace(/"/g, '&quot;')}" placeholder="My Animated Movie" style="width:100%;box-sizing:border-box;padding:10px 12px;margin-bottom:12px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);background:#090a0e;color:#f3f4f6;font-size:0.88rem;outline:none;">

                <label style="display:block;font-size:0.78rem;color:#d1d5db;margin-bottom:5px;font-weight:500;">Description</label>
                <textarea id="msPubDesc" rows="3" placeholder="Briefly explain this movie..." style="width:100%;box-sizing:border-box;padding:10px 12px;margin-bottom:12px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);background:#090a0e;color:#f3f4f6;font-size:0.85rem;outline:none;resize:vertical;"></textarea>

                <label style="display:block;font-size:0.78rem;color:#d1d5db;margin-bottom:5px;font-weight:500;">Access & Pricing</label>
                <select id="msPubTier" style="width:100%;box-sizing:border-box;padding:10px 12px;margin-bottom:12px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);background:#090a0e;color:#f3f4f6;font-size:0.86rem;outline:none;">
                    <option value="public">Public (Free to watch &amp; remix)</option>
                    <option value="protected_code">Protected Source Code (Paid remix)</option>
                    <option value="subscriber_only">Pro Subscribers Only</option>
                    <option value="store_sale">Paid Marketplace Item</option>
                </select>

                <div id="msPubPriceRow" style="display:none;margin-bottom:14px;">
                    <label style="display:block;font-size:0.78rem;color:#d1d5db;margin-bottom:5px;font-weight:500;">Price (USD)</label>
                    <input type="number" id="msPubPrice" value="2.99" min="0.99" max="999" step="0.50" style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);background:#090a0e;color:#34d399;font-size:0.9rem;font-weight:600;outline:none;">
                </div>

                <div id="msPubStatus" style="display:none;margin-bottom:12px;font-size:0.8rem;color:#f87171;"></div>

                <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:6px;">
                    <button type="button" id="msPubCancel" style="padding:9px 14px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);background:transparent;color:#d1d5db;font-size:0.84rem;cursor:pointer;">Cancel</button>
                    <button type="button" id="msPubSubmit" style="padding:9px 16px;border-radius:8px;border:0;background:#f3f4f6;color:#090a0e;font-size:0.84rem;font-weight:600;cursor:pointer;">Publish to XtraPath</button>
                </div>
            </div>
        `;
        document.body.appendChild(wrap);

        const close = () => wrap.remove();
        const tierSel = wrap.querySelector('#msPubTier');
        const priceRow = wrap.querySelector('#msPubPriceRow');
        const submitBtn = wrap.querySelector('#msPubSubmit');
        const statusEl = wrap.querySelector('#msPubStatus');

        tierSel.addEventListener('change', () => {
            priceRow.style.display = tierSel.value === 'public' ? 'none' : 'block';
        });

        wrap.querySelector('#msPubClose').onclick = close;
        wrap.querySelector('#msPubCancel').onclick = close;
        wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });

        submitBtn.onclick = async () => {
            const title = wrap.querySelector('#msPubTitle').value.trim();
            const desc = wrap.querySelector('#msPubDesc').value.trim();
            const accessTier = tierSel.value;
            const price = accessTier === 'public' ? 0 : (parseFloat(wrap.querySelector('#msPubPrice').value) || 2.99);

            if (!title) {
                wrap.querySelector('#msPubTitle').focus();
                return;
            }

            submitBtn.disabled = true;
            submitBtn.textContent = 'Publishing...';
            statusEl.style.display = 'none';

            try {
                await onPublish({ title, desc, accessTier, price });
                close();
            } catch (err) {
                statusEl.textContent = err.message || 'Publish failed. Please try again.';
                statusEl.style.display = 'block';
                submitBtn.disabled = false;
                submitBtn.textContent = 'Publish to XtraPath';
            }
        };
    }

    async function publishMovieProject() {
        const client = await ensureSupabaseClient();
        if (!client || !client.auth) {
            alert('Database client is not ready yet. Please refresh and sign in.');
            return;
        }
        const { data: authData } = await client.auth.getUser();
        const user = authData?.user;
        if (!user) {
            alert('Please sign in before publishing.');
            return;
        }

        const threads = typeof window.getMovieScenesSnapshot === 'function' ? window.getMovieScenesSnapshot() : [];
        if (!threads || !threads.length) {
            alert('Create at least one scene before publishing.');
            return;
        }

        const defaultTitle = threads[0]?.title || 'Untitled Movie';
        openPublishModal(defaultTitle, threads.length, async ({ title, desc, accessTier, price }) => {
            let mediaUrl = '';
            const thumbBlob = await captureCanvasThumbnailBlob();
            if (thumbBlob) {
                mediaUrl = await uploadThumbnailToR2(thumbBlob);
            }

            const isProtectedCode = accessTier === 'protected_code';
            const isSubscriberOnly = accessTier === 'subscriber_only';
            const isForSale = accessTier === 'store_sale';
            const aspect = document.body.getAttribute('data-aspect') || '16:9';

            const cleanScenes = threads.map((sc, idx) => ({
                id: sc.id || `scene_${String(idx + 1).padStart(2, '0')}`,
                sceneNum: String(idx + 1).padStart(2, '0'),
                title: sc.title || `Scene ${idx + 1}`,
                engine: sc.engine || 'cartoon_studio',
                code: sc.code || (sc.branches && sc.branches['scene.js']) || '',
                branches: sc.branches || {},
                shots: sc.shots || [],
                stage: sc.stage || 'clean_grid',
                lighting: sc.lighting || 'daylight',
                accent: sc.accent || '#60a5fa',
                transition: sc.transition || { type: 'dissolve', name: 'Cross Dissolve', duration: 0.6 },
            }));

            const postSource = {
                engine: 'movie_studio',
                aspectRatio: aspect,
                sceneCount: cleanScenes.length,
                scenes: cleanScenes,
                code: JSON.stringify(cleanScenes, null, 2),
                access_tier: accessTier,
                is_premium: isSubscriberOnly,
                subscriber_only: isSubscriberOnly,
                is_source_protected: isProtectedCode || isForSale,
                code_access: (isProtectedCode || isForSale) ? 'paid' : 'free',
                code_price: (isProtectedCode || isForSale) ? price : 0,
                is_for_sale: isForSale,
                price: isForSale ? price : 0,
            };

            const newPostData = {
                title,
                description: desc,
                video_url: mediaUrl,
                pdf_url: '',
                media_type: 'image/png',
                format: 'cartoon_studio',
                source: postSource,
                original_id: window._movieRemixOriginalId || null,
                user_id: user.id,
                username: localStorage.getItem('username') || 'Creator',
                avatar_url: localStorage.getItem('avatarUrl') || '',
            };

            const { error } = await client.from('posts').insert([newPostData]).select();
            if (error) throw error;

            if (typeof window.showToast === 'function') {
                window.showToast('Published to XtraPath!');
            } else {
                alert('Movie published to XtraPath!');
            }
        });
    }

    async function loadMovieRemixFromUrl() {
        const params = new URLSearchParams(window.location.search);
        const postId = params.get('id') || params.get('remix');
        if (!postId) return;

        const client = await ensureSupabaseClient();
        if (!client) return;

        try {
            if (window.PaymentManager && typeof window.PaymentManager.verifyEntitlements === 'function') {
                await window.PaymentManager.verifyEntitlements(true).catch(() => {});
            }
            const { data: post, error } = await client.from('posts').select('*').eq('id', postId).maybeSingle();
            if (error || !post) return;

            let src = post.source || {};
            if (typeof src === 'string') {
                try { src = JSON.parse(src); } catch (_) { src = {}; }
            }

            const currentUserId = localStorage.getItem('userId');
            const isAuthor = currentUserId && post.user_id && String(currentUserId) === String(post.user_id);
            const isProtected = src.is_source_protected === true ||
                src.code_access === 'paid' ||
                src.access_tier === 'protected_code' ||
                src.access_tier === 'store_sale' ||
                src.is_for_sale === true ||
                (Number(src.code_price) > 0) ||
                (Number(src.price) > 0);
            const isUnlocked = window.PaymentManager ? window.PaymentManager.isItemUnlocked(post.id) : false;

            if (isProtected && !isAuthor && !isUnlocked) {
                const price = Number(src.price || src.code_price || 2.99);
                if (window.PaymentManager && typeof window.PaymentManager.openNativeInPageCheckout === 'function') {
                    window.PaymentManager.openNativeInPageCheckout({
                        itemId: post.id,
                        title: post.title || 'Protected Movie Source',
                        priceUSD: price,
                        format: 'MOVIE',
                    }, () => loadMovieRemixFromUrl());
                } else {
                    alert('Purchase required to remix this movie source code.');
                }
                return;
            }

            const scenes = Array.isArray(src.scenes) ? src.scenes : null;
            if (scenes && scenes.length && typeof window.applyImportedMovieScenes === 'function') {
                window._movieRemixOriginalId = post.id;
                window.applyImportedMovieScenes(scenes, src.aspectRatio || '16:9');
                if (typeof window.showToast === 'function') {
                    window.showToast(`Loaded "${post.title || 'Movie'}" for remix`);
                }
            }
        } catch (err) {
            console.warn('[MoviePublish] Remix load failed:', err);
        }
    }

    window.publishMovieProject = publishMovieProject;
    window.loadMovieRemixFromUrl = loadMovieRemixFromUrl;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setTimeout(loadMovieRemixFromUrl, 350));
    } else {
        setTimeout(loadMovieRemixFromUrl, 350);
    }
})();
