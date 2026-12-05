(function () {
    'use strict';

    if (window.lampa_bridge_player_ready) return;
    window.lampa_bridge_player_ready = true;

    var DEFAULT_PACKAGE = 'com.lampabridge.player';
    var DEFAULT_TORRSERVER = 'http://127.0.0.1:8090';
    var DEFAULT_JACRED_URL = 'https://jr.maxvol.pro';
    var PLUGIN_SERVER_BASE = 'http://127.0.0.1:8091';
    var MAX_URI_LENGTH = 7000;

    function isAndroidEnv() {
        try {
            if (window.Lampa && Lampa.Platform && Lampa.Platform.is) {
                if (Lampa.Platform.is('android')) return true;
            }
            return /Android/i.test(navigator.userAgent || '') || typeof window.AndroidJS !== 'undefined';
        } catch (e) {
            return false;
        }
    }

    function getStorageBool(key, fallback) {
        if (!window.Lampa || !Lampa.Storage) return fallback;
        var val = Lampa.Storage.get(key, fallback);
        if (val === false || val === 'false' || val === 0 || val === '0') return false;
        if (val === true || val === 'true' || val === 1 || val === '1') return true;
        return fallback;
    }

    function getStorageString(key, fallback) {
        if (!window.Lampa || !Lampa.Storage) return fallback;
        var val = Lampa.Storage.get(key, fallback);
        return val ? String(val) : fallback;
    }

    function wakeEmbeddedTorrServer() {
        try {
            var tsUrl = getStorageString('torrserver_url', '');
            if (tsUrl && tsUrl.indexOf('127.0.0.1:8090') === -1 && tsUrl.indexOf('localhost:8090') === -1) {
                return;
            }
            if (typeof fetch === 'function') {
                fetch(PLUGIN_SERVER_BASE + '/start-torrserver', { mode: 'no-cors' }).catch(function () {});
            } else {
                var img = new Image();
                img.src = PLUGIN_SERVER_BASE + '/start-torrserver?t=' + Date.now();
            }
        } catch (e) { /* ignore */ }
    }

    function configureJacredParser(forceUpdate) {
        try {
            if (!window.Lampa || !Lampa.Storage || !Lampa.Storage.set) return;
            var jacredUrl = getStorageString('lampa_bridge_jacred_url', DEFAULT_JACRED_URL)
                .replace(/\/+$/, '');
            var currentJackett = getStorageString('jackett_url', '');
            if (forceUpdate || !currentJackett) {
                Lampa.Storage.set('parser_use', true);
                Lampa.Storage.set('parser_torrent_type', 'jackett');
                Lampa.Storage.set('jackett_url', jacredUrl);
                Lampa.Storage.set('jackett_key', '1');
                Lampa.Storage.set('jackett_interview', 'healthy');
            }
            var currentTs = getStorageString('torrserver_url', '');
            if (forceUpdate || !currentTs) {
                Lampa.Storage.set('torrserver_url', DEFAULT_TORRSERVER);
                Lampa.Storage.set('torrserver_use_link', 'one');
            }
        } catch (e) { /* ignore */ }
    }

    function isTorrUrl(url) {
        if (!url) return false;
        var lower = String(url).toLowerCase();
        return lower.indexOf('magnet:') === 0 ||
            lower.indexOf('.torrent') !== -1 ||
            ((lower.indexOf('127.0.0.1:') !== -1 || lower.indexOf('localhost:') !== -1) &&
                (lower.indexOf('/stream') !== -1 || lower.indexOf('/play') !== -1));
    }

    function extractPlayUrl(data) {
        if (!data) return '';
        if (typeof data === 'string') return data;
        if (data.url && typeof data.url === 'string') return data.url;
        if (data.hls && typeof data.hls === 'string') return data.hls;
        if (data.file && typeof data.file === 'string') return data.file;
        if (data.quality && typeof data.quality === 'object') {
            var keys = Object.keys(data.quality);
            for (var i = 0; i < keys.length; i++) {
                var candidate = data.quality[keys[i]];
                if (typeof candidate === 'string' && candidate) return candidate;
            }
        }
        return '';
    }

    function normalizeSubtitles(subs) {
        if (!Array.isArray(subs)) return [];
        var out = [];
        for (var i = 0; i < subs.length; i++) {
            var s = subs[i];
            if (!s) continue;
            if (typeof s === 'string') {
                out.push({ url: s, label: 'Субтитры ' + (i + 1) });
            } else if (s.url || s.file) {
                out.push({
                    url: s.url || s.file,
                    label: s.label || s.name || s.lang || ('Субтитры ' + (i + 1)),
                    lang: s.lang || s.language || 'und'
                });
            }
        }
        return out;
    }

    function normalizePlaylist(list) {
        if (!Array.isArray(list)) return [];
        var out = [];
        var limit = Math.min(list.length, 10);
        for (var i = 0; i < limit; i++) {
            var item = list[i];
            var u = extractPlayUrl(item);
            if (!u) continue;
            out.push({
                url: u,
                title: (item && item.title) ? String(item.title) : ('Элемент ' + (i + 1)),
                poster: (item && item.poster) ? String(item.poster) : undefined
            });
        }
        return out;
    }

    function resolveActiveCard(data) {
        if (data && data.card) return data.card;
        try {
            if (window.Lampa && Lampa.Activity && Lampa.Activity.active) {
                var act = Lampa.Activity.active();
                if (act && act.movie) return act.movie;
                if (act && act.card) return act.card;
            }
        } catch (e) { /* ignore */ }
        return null;
    }

    function buildQueryParams(data, url) {
        var parts = [];
        function addParam(k, v) {
            if (v === undefined || v === null || v === '') return;
            parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
        }

        var card = resolveActiveCard(data);
        var title = (data && data.title) || (card && (card.title || card.name)) || 'Видео Lampa';
        var sourceLabel = isTorrUrl(url) ? 'TorrServer' : 'Lampa';

        addParam('url', url);
        addParam('title', title);
        addParam('poster', (data && data.poster) || (card && card.img) || '');
        addParam('source', sourceLabel);

        if (data && data.timeline && typeof data.timeline.time === 'number' && data.timeline.time > 0) {
            addParam('position', Math.floor(data.timeline.time * 1000));
        }

        if (card) {
            if (card.id) addParam('tmdb', card.id);
            if (card.imdb_id) addParam('imdb', card.imdb_id);
            if (card.kinopoisk_id) addParam('kp', card.kinopoisk_id);
            var orig = card.original_title || card.original_name || '';
            if (orig) addParam('original_title', orig);
            var rDate = card.release_date || card.first_air_date || '';
            if (rDate) addParam('year', String(rDate).slice(0, 4));
            var mediaType = (card.first_air_date || card.number_of_seasons || card.name) ? 'series' : 'movie';
            addParam('type', mediaType);
        }

        if (data && typeof data.season === 'number') addParam('season', data.season);
        if (data && typeof data.episode === 'number') addParam('episode', data.episode);

        if (data && data.headers && typeof data.headers === 'object') {
            try {
                addParam('headers', JSON.stringify(data.headers));
            } catch (e) { /* ignore */ }
        }

        var subs = normalizeSubtitles(data && data.subtitles);
        if (subs.length > 0) {
            try {
                addParam('subtitles', JSON.stringify(subs));
            } catch (e2) { /* ignore */ }
        }

        var playlist = normalizePlaylist(data && data.playlist);
        if (playlist.length > 1) {
            try {
                var plJson = JSON.stringify(playlist);
                var candidate = parts.join('&') + '&playlist=' + encodeURIComponent(plJson);
                if (candidate.length < MAX_URI_LENGTH) {
                    addParam('playlist', plJson);
                    if (typeof data.index === 'number') addParam('index', data.index);
                }
            } catch (e3) { /* ignore */ }
        }

        return parts.join('&');
    }

    function launchAndroidPlayer(data, url) {
        var pkg = getStorageString('lampa_bridge_package', DEFAULT_PACKAGE);
        var mode = getStorageString('lampa_bridge_mode', 'intent');
        var query = buildQueryParams(data || {}, url);

        if (mode === 'android_native' && window.Lampa && Lampa.Android && Lampa.Android.openPlayer) {
            try {
                Lampa.Android.openPlayer(url, data || {});
                return true;
            } catch (e) { /* fallback below */ }
        }

        var deepLinkUrl = (mode === 'scheme')
            ? ('lampabridge://play?' + query)
            : ('intent://play?' + query + '#Intent;scheme=lampabridge;package=' + encodeURIComponent(pkg) + ';end');

        try {
            window.location.href = deepLinkUrl;
            return true;
        } catch (err) {
            try {
                window.open(deepLinkUrl, '_system');
                return true;
            } catch (err2) {
                return false;
            }
        }
    }

    function installPlayerHook() {
        if (!window.Lampa || !Lampa.Player || Lampa.Player._lampaBridgeHooked) return;

        var originalPlay = Lampa.Player.play;
        Lampa.Player._lampaBridgeHooked = true;

        Lampa.Player.play = function (data) {
            var enabled = getStorageBool('lampa_bridge_enabled', true);
            var url = extractPlayUrl(data);

            if (enabled && isAndroidEnv() && url && !(data && data._forceInternalLampa)) {
                if (isTorrUrl(url)) {
                    wakeEmbeddedTorrServer();
                }
                if (launchAndroidPlayer(data, url)) {
                    if (Lampa.Noty && Lampa.Noty.show) {
                        Lampa.Noty.show('Открытие LampaBridge Player...');
                    }
                    return;
                }
            }

            return originalPlay.apply(Lampa.Player, arguments);
        };
    }

    function installTorrServerAutoWake() {
        if (!window.Lampa || !Lampa.Listener || window._lampaBridgeTorrHooked) return;
        window._lampaBridgeTorrHooked = true;

        Lampa.Listener.follow('activity', function (e) {
            if (e && e.type === 'start' && e.component === 'torrents') {
                wakeEmbeddedTorrServer();
            }
        });
        Lampa.Listener.follow('torrent', function () {
            wakeEmbeddedTorrServer();
        });
    }

    function installCardButton() {
        if (!window.Lampa || !Lampa.Listener || window._lampaBridgeFullHooked) return;
        window._lampaBridgeFullHooked = true;

        Lampa.Listener.follow('full', function (e) {
            if (e.type !== 'complite') return;
            try {
                var render = e.object.activity.render();
                var container = render.find('.full-start-new__buttons, .full-start__buttons').first();
                if (!container.length) return;

                var movie = (e.data && e.data.movie) ? e.data.movie : {};

                if (!container.find('.button--lampabridge').length) {
                    var btn = $('<div class="full-start__button selector button--lampabridge">' +
                        '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">' +
                        '<path d="M8 5v14l11-7z"/></svg>' +
                        '<span>LampaBridge</span></div>');

                    btn.on('hover:enter', function () {
                        var pkg = getStorageString('lampa_bridge_package', DEFAULT_PACKAGE);
                        var mode = getStorageString('lampa_bridge_mode', 'intent');
                        var title = movie.title || movie.name || 'Lampa';
                        var originalTitle = movie.original_title || movie.original_name || '';
                        var releaseDate = movie.release_date || movie.first_air_date || '';
                        var year = releaseDate ? String(releaseDate).slice(0, 4) : '';
                        var imdb = movie.imdb_id || '';
                        var tmdb = movie.id || '';
                        var kp = movie.kinopoisk_id || '';
                        var mediaType = (movie.first_air_date || movie.number_of_seasons || movie.name) ? 'series' : 'movie';
                        var query = 'imdb=' + encodeURIComponent(imdb) +
                            '&tmdb=' + encodeURIComponent(tmdb) +
                            '&kp=' + encodeURIComponent(kp) +
                            '&type=' + encodeURIComponent(mediaType) +
                            '&title=' + encodeURIComponent(title) +
                            '&original_title=' + encodeURIComponent(originalTitle) +
                            '&year=' + encodeURIComponent(year) +
                            '&source=TorrServer';

                        if (!imdb && !tmdb && !kp) {
                            if (Lampa.Noty && Lampa.Noty.show) {
                                Lampa.Noty.show('Нет идентификатора IMDb/TMDB для запуска плеера');
                            }
                            return;
                        }
                        if (Lampa.Noty && Lampa.Noty.show) {
                            Lampa.Noty.show('Открытие плеера LampaBridge...');
                        }
                        var uri = (mode === 'scheme')
                            ? ('lampabridge://play?' + query)
                            : ('intent://play?' + query + '#Intent;scheme=lampabridge;package=' + encodeURIComponent(pkg) + ';end');
                        window.location.href = uri;
                    });

                    container.append(btn);
                }

                if (!container.find('.button--lampabridge-torrserver').length) {
                    var torrBtn = $('<div class="full-start__button selector button--lampabridge-torrserver">' +
                        '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">' +
                        '<path d="M4 6h16v4H4V6zm0 6h16v4H4v-4zm0 6h16v2H4v-2z"/></svg>' +
                        '<span>TorrServer</span></div>');

                    torrBtn.on('hover:enter', function () {
                        configureJacredParser(true);
                        wakeEmbeddedTorrServer();

                        var searchTitle = movie.title || movie.name || '';
                        var origTitle = movie.original_title || movie.original_name || searchTitle;

                        if (Lampa.Activity && Lampa.Activity.push) {
                            Lampa.Activity.push({
                                url: '',
                                title: 'TorrServer',
                                component: 'torrents',
                                search: searchTitle || origTitle,
                                search_one: searchTitle || origTitle,
                                search_two: origTitle || searchTitle,
                                movie: movie,
                                page: 1
                            });
                        }
                    });

                    container.append(torrBtn);
                }
            } catch (err) {
                /* ignore UI injection issues on non-standard skins */
            }
        });
    }

    function registerSettings() {
        if (!window.Lampa || !Lampa.SettingsApi || window._lampaBridgeSettingsRegistered) return;
        window._lampaBridgeSettingsRegistered = true;

        Lampa.SettingsApi.addComponent({
            component: 'lampa_bridge',
            name: 'LampaBridge Player',
            icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>'
        });

        Lampa.SettingsApi.addParam({
            component: 'lampa_bridge',
            param: {
                name: 'lampa_bridge_enabled',
                type: 'trigger',
                default: true
            },
            field: {
                name: 'Перехватывать воспроизведение',
                description: 'Автоматически открывать фильмы, сериалы и торренты в LampaBridge Player'
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'lampa_bridge',
            param: {
                name: 'lampa_bridge_mode',
                type: 'select',
                values: {
                    intent: 'Android Intent URI (рекомендуется)',
                    scheme: 'Схема lampabridge://',
                    android_native: 'Lampa.Android.openPlayer'
                },
                default: 'intent'
            },
            field: {
                name: 'Способ запуска',
                description: 'Выберите способ открытия LampaBridge Player из WebView'
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'lampa_bridge',
            param: {
                name: 'lampa_bridge_package',
                type: 'input',
                values: '',
                default: DEFAULT_PACKAGE
            },
            field: {
                name: 'Имя пакета приложения',
                description: 'Идентификатор Android-приложения (по умолчанию: com.lampabridge.player)'
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'lampa_bridge',
            param: {
                name: 'lampa_bridge_jacred_url',
                type: 'input',
                values: '',
                default: DEFAULT_JACRED_URL
            },
            field: {
                name: 'Сервер торрентов (JacRed)',
                description: 'Адрес парсера торрентов для кнопки TorrServer'
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'lampa_bridge',
            param: {
                name: 'lampa_bridge_use_embedded_ts',
                type: 'button'
            },
            field: {
                name: 'Подключить встроенный TorrServer (127.0.0.1:8090)',
                description: 'Автоматически запускается для торрентов и выключается при выходе из плеера'
            },
            onChange: function () {
                configureJacredParser(true);
                wakeEmbeddedTorrServer();
                if (Lampa.Noty && Lampa.Noty.show) {
                    Lampa.Noty.show('TorrServer настроен на ' + DEFAULT_TORRSERVER);
                }
            }
        });
    }

    function initPlugin() {
        registerSettings();
        configureJacredParser(false);
        installPlayerHook();
        installTorrServerAutoWake();
        installCardButton();
    }

    if (window.appready) {
        initPlugin();
    } else if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') initPlugin();
        });
    } else {
        document.addEventListener('DOMContentLoaded', initPlugin);
    }
})();
