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

    async function uploadFileToR2(fileOrBlob, filename, folder) {
        const token = await getAccessToken();
        if (!token) return '';
        const fd = new FormData();
        fd.append('file', fileOrBlob, filename);
        const resp = await fetch(`/api/media/upload?folder=${encodeURIComponent(folder || 'media')}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: fd,
        });
        if (!resp.ok) return '';
        const data = await resp.json().catch(() => ({}));
        return data.url || '';
    }

    function openMetaDialog(defaultTitle, onContinue) {
        const existing = document.getElementById('msPublishMetaModal');
        if (existing) existing.remove();

        const wrap = document.createElement('div');
        wrap.id = 'msPublishMetaModal';
        wrap.style.cssText = 'position:fixed;inset:0;z-index:999998;background:rgba(0,0,0,0.78);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;';
        wrap.innerHTML = `
            <div style="width:100%;max-width:440px;background:#111318;border:1px solid rgba(255,255,255,0.12);border-radius:16px;padding:22px;color:#f3f4f6;box-shadow:0 24px 60px rgba(0,0,0,0.75);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                    <h3 style="margin:0;font-size:1.05rem;font-weight:700;">Publish Movie</h3>
                    <button type="button" id="msPubClose" style="background:none;border:0;color:#9ca3af;font-size:1.3rem;cursor:pointer;">&times;</button>
                </div>
                <label style="display:block;font-size:0.78rem;color:#9ca3af;margin-bottom:5px;">Title</label>
                <input type="text" id="msPubTitle" value="${String(defaultTitle || '').replace(/"/g, '&quot;')}" placeholder="My Animated Movie" style="width:100%;box-sizing:border-box;padding:10px 12px;margin-bottom:12px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);background:#090a0e;color:#f3f4f6;font-size:0.88rem;outline:none;">
                <label style="display:block;font-size:0.78rem;color:#9ca3af;margin-bottom:5px;">Description</label>
                <textarea id="msPubDesc" rows="3" placeholder="What is this movie about?" style="width:100%;box-sizing:border-box;padding:10px 12px;margin-bottom:12px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);background:#090a0e;color:#f3f4f6;font-size:0.85rem;outline:none;resize:vertical;"></textarea>
                <label style="display:block;font-size:0.78rem;color:#9ca3af;margin-bottom:5px;">Optional rendered MP4 video</label>
                <input type="file" id="msPubVideo" accept="video/mp4,video/webm" style="width:100%;margin-bottom:18px;font-size:0.78rem;color:#9ca3af;">
                <div style="display:flex;gap:10px;justify-content:flex-end;">
                    <button type="button" id="msPubCancel" style="padding:9px 14px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);background:transparent;color:#d1d5db;font-size:0.84rem;cursor:pointer;">Cancel</button>
                    <button type="button" id="msPubNext" style="padding:9px 16px;border-radius:8px;border:0;background:#f3f4f6;color:#090a0e;font-size:0.84rem;font-weight:600;cursor:pointer;">Continue to Pricing</button>
                </div>
            </div>
        `;
        document.body.appendChild(wrap);

        const close = () => wrap.remove();
        wrap.querySelector('#msPubClose').onclick = close;
        wrap.querySelector('#msPubCancel').onclick = close;
        wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
        wrap.querySelector('#msPubNext').onclick = () => {
            const title = wrap.querySelector('#msPubTitle').value.trim();
            const desc = wrap.querySelector('#msPubDesc').value.trim();
            const videoFile = wrap.querySelector('#msPubVideo').files?.[0] || null;
            if (!title) {
                wrap.querySelector('#msPubTitle').focus();
                return;
            }
            close();
            onContinue({ title, desc, videoFile });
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
        openMetaDialog(defaultTitle, ({ title, desc, videoFile }) => {
            const launchPublish = async (tierOpts) => {
                try {
                    let mediaUrl = '';
                    let mediaType = 'image/png';

                    if (videoFile) {
                        mediaUrl = await uploadFileToR2(videoFile, videoFile.name, 'movies');
                        if (mediaUrl) mediaType = videoFile.type || 'video/mp4';
                    }
                    if (!mediaUrl) {
                        const thumbBlob = await captureCanvasThumbnailBlob();
                        if (thumbBlob) {
                            mediaUrl = await uploadFileToR2(thumbBlob, `movie-${Date.now()}.png`, 'thumbnails');
                        }
                    }

                    const isFree = tierOpts.accessTier === 'free';
                    const isForSale = !!tierOpts.isForSale;
                    const isPremium = !!tierOpts.isPremium;
                    const isProtected = !isFree && !!tierOpts.isSourceProtected;
                    const priceVal = isFree ? 0 : Number(tierOpts.price || 0);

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
                        access_tier: isForSale ? 'store_sale' : (isPremium ? 'subscriber_only' : (isProtected ? 'protected_code' : 'public')),
                        is_premium: isPremium,
                        subscriber_only: isPremium,
                        is_source_protected: isProtected,
                        code_access: isProtected ? 'paid' : 'free',
                        code_price: isProtected ? priceVal : 0,
                        is_for_sale: isForSale,
                        price: isForSale ? priceVal : 0,
                    };

                    const newPostData = {
                        title,
                        description: desc,
                        video_url: mediaUrl,
                        pdf_url: '',
                        media_type: mediaType,
                        format: 'cartoon_studio',
                        source: postSource,
                        original_id: window._movieRemixOriginalId || null,
                        user_id: user.id,
                        username: localStorage.getItem('username') || 'Creator',
                        avatar_url: localStorage.getItem('avatarUrl') || '',
                    };

                    const { error } = await client.from('posts').insert([newPostData]).select();
                    if (error) throw error;

                    if (typeof tierOpts.closeModal === 'function') tierOpts.closeModal();
                    if (typeof window.showToast === 'function') {
                        window.showToast('Published to XtraPath!');
                    } else {
                        alert('Movie published to XtraPath!');
                    }
                } catch (err) {
                    console.error('[MoviePublish] Failed:', err);
                    if (typeof tierOpts.closeModal === 'function') tierOpts.closeModal();
                    alert('Publish failed: ' + (err.message || err));
                }
            };

            if (window.PaymentManager && typeof window.PaymentManager.openPublishingOptionsModal === 'function') {
                window.PaymentManager.openPublishingOptionsModal({
                    itemType: 'simulation',
                    title,
                    defaultPrice: 4.99,
                    onConfirm: launchPublish,
                });
            } else {
                launchPublish({ accessTier: 'free', isForSale: false, isPremium: false, isSourceProtected: false, price: 0 });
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

