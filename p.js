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
