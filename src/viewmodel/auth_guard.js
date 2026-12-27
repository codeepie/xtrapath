/**
 * Lightweight Auth / Login Wall Guard for standalone XtraPath / XtraAnim tools
 * (e.g. Movie Studio, XtraGraph) that do not load the full feed script.js.
 */
(function () {
    function hasSupabaseLocalToken() {
        try {
            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (k && k.indexOf('sb-') === 0 && k.indexOf('-auth-token') !== -1) {
                    var raw = localStorage.getItem(k);
                    if (raw) {
                        var parsed = JSON.parse(raw);
                        if (parsed && parsed.user && parsed.user.id) {
                            localStorage.setItem('userId', parsed.user.id);
                            return true;
                        }
                    }
                }
            }
        } catch (_) {}
        return false;
    }

    var localUserId = null;
    try {
        localUserId = localStorage.getItem('userId');
    } catch (_) {}

    if (localUserId || hasSupabaseLocalToken()) {
        return;
    }

    // No authenticated session found: hide page immediately and redirect to login wall ('/')
    try {
        document.documentElement.style.visibility = 'hidden';
    } catch (_) {}

    window.location.replace('/');
})();

