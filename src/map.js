/**
 * Copyright (C) [2026] [LCH0426]
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

/**
 * NECE 网页地图模块
 * 调用 unmined-cli 渲染主世界、地狱、末地地图
 */

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var U = require('./utils');

var _deps = {};

var MAP_DIR = path.join(__dirname, '..', 'data', 'map');
var UNMINED_DIR = path.join(__dirname, '..', 'unmined');
var CLI_PATH = path.join(UNMINED_DIR, 'unmined-cli.exe');

var DIMENSIONS = ['overworld', 'nether', 'end'];

var MAP_KEY = crypto.randomBytes(16).toString('hex');
var _rendering = false;
var _lastRender = 0;
var _lastError = '';
var _renderStartedAt = 0;

var ZOOM_OUT = -5;
var ZOOM_IN = 1;

// 下界默认跳过顶层基岩，渲染屋顶以下的地形
var DIMENSION_ARGS = {
    nether: ' --topY=120 --bottomY=0'
};

var SOURCE_LABELS = {
    auto: '自动渲染',
    console: '手动渲染（控制台）',
    command: '手动渲染（游戏内）',
    web: '手动渲染（网页）'
};

var DEFAULT_SETTINGS = {
    autoRenderEnabled: true,
    scheduleMode: 'interval',
    intervalMinutes: 120,
    fixedTimes: [],
    chunkProcessors: 0
};
var _settings = null;
var _schedulerTimer = null;
var _saveBusy = false;
var _saveHeld = false;
var _fixedLastKey = '';

function init(deps) {
    _deps = deps || {};
    loadSettings();
    registerCommands();
    mc.listen('onServerStarted', function() {
        startScheduler();
    });
    try {
        ll.onUnload(function() {
            stopScheduler();
            stopReleaseRescue();
        });
    } catch (e) {}
}

/** 规范化整数配置 */
function normalizeInt(value, min, max, fallback) {
    var n = Math.floor(Number(value));
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
}

/** 规范化固定渲染时间列表 */
function normalizeFixedTimes(value) {
    var list = value;
    if (typeof list === 'string') list = list.split(/[,，\s]+/);
    if (!Array.isArray(list)) return [];
    var seen = {};
    var result = [];
    list.forEach(function(item) {
        var m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(item || '').trim());
        if (!m) return;
        var text = ('0' + m[1]).slice(-2) + ':' + m[2];
        if (seen[text]) return;
        seen[text] = true;
        result.push(text);
    });
    result.sort();
    return result;
}

/** 读取地图设置 */
function loadSettings() {
    var stored = null;
    try { stored = _deps.getSettings ? _deps.getSettings() : null; } catch (e) {}
    stored = stored || {};
    _settings = {
        autoRenderEnabled: typeof stored.autoRenderEnabled === 'boolean' ? stored.autoRenderEnabled : DEFAULT_SETTINGS.autoRenderEnabled,
        scheduleMode: stored.scheduleMode === 'fixed' ? 'fixed' : 'interval',
        intervalMinutes: normalizeInt(stored.intervalMinutes, 5, 10080, DEFAULT_SETTINGS.intervalMinutes),
        fixedTimes: normalizeFixedTimes(stored.fixedTimes),
        chunkProcessors: normalizeInt(stored.chunkProcessors, 0, 256, DEFAULT_SETTINGS.chunkProcessors)
    };
    return _settings;
}

/** 获取地图设置 */
function getSettings() {
    return loadSettings();
}

/** 更新地图设置并重启定时器 */
function updateSettings(next) {
    next = next || {};
    var current = loadSettings();
    var merged = {
        autoRenderEnabled: typeof next.autoRenderEnabled === 'boolean' ? next.autoRenderEnabled : current.autoRenderEnabled,
        scheduleMode: next.scheduleMode === 'fixed' ? 'fixed' : next.scheduleMode === 'interval' ? 'interval' : current.scheduleMode,
        intervalMinutes: normalizeInt(next.intervalMinutes !== undefined ? next.intervalMinutes : current.intervalMinutes, 5, 10080, current.intervalMinutes),
        fixedTimes: next.fixedTimes !== undefined ? normalizeFixedTimes(next.fixedTimes) : current.fixedTimes,
        chunkProcessors: normalizeInt(next.chunkProcessors !== undefined ? next.chunkProcessors : current.chunkProcessors, 0, 256, current.chunkProcessors)
    };
    _settings = merged;
    try {
        if (_deps.saveSettings) _deps.saveSettings(merged);
    } catch (e) {
        logger.warn('[Map] 保存地图设置失败: ' + e.message);
    }
    restartScheduler();
    return merged;
}

/** 启动定时渲染 */
function startScheduler() {
    stopScheduler();
    var settings = loadSettings();
    if (!settings.autoRenderEnabled) return;
    _fixedLastKey = '';
    if (settings.scheduleMode === 'fixed' && settings.fixedTimes.length > 0) {
        var times = settings.fixedTimes.slice();
        _schedulerTimer = setInterval(function() {
            checkFixedTimes(times);
        }, 20000);
        logger.info('[Map] 定时渲染已开启，固定时间：' + times.join(', '));
        return;
    }
    var intervalMs = settings.intervalMinutes * 60 * 1000;
    if (intervalMs < 60000) return;
    _schedulerTimer = setInterval(function() {
        if (_rendering || _saveBusy || _saveHeld) return;
        render(false, 'auto');
    }, intervalMs);
    logger.info('[Map] 定时渲染已开启，间隔 ' + settings.intervalMinutes + ' 分钟');
}

/** 检查固定时间是否到达 */
function checkFixedTimes(times) {
    if (_rendering || _saveBusy || _saveHeld) return;
    var now = new Date();
    var hh = ('0' + now.getHours()).slice(-2);
    var mm = ('0' + now.getMinutes()).slice(-2);
    var timeText = hh + ':' + mm;
    if (times.indexOf(timeText) < 0) return;
    var key = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate() + ' ' + timeText;
    if (_fixedLastKey === key) return;
    _fixedLastKey = key;
    render(false, 'auto');
}

/** 停止定时渲染 */
function stopScheduler() {
    if (_schedulerTimer) {
        clearInterval(_schedulerTimer);
        _schedulerTimer = null;
    }
}

/** 重启定时渲染 */
function restartScheduler() {
    startScheduler();
}

/** 注册渲染命令 */
function registerCommands() {
    try {
        mc.regConsoleCmd('maprender', '重新渲染网页地图', function(args) {
            var force = !!(args && args.length > 0 && String(args[0]).toLowerCase() === 'force');
            var result = render(force, 'console');
            logger.info('[Map] ' + result.msg);
        });
    } catch (e) {
        logger.error('[Map] 控制台命令注册失败: ' + e.message);
    }
    try {
        var cmd = mc.newCommand('maprender', '重新渲染网页地图', PermType.GameMasters);
        cmd.overload([]);
        cmd.setCallback(function(_cmd, _origin, output) {
            var result = render(false, 'command');
            if (output && output.success) output.success(result.msg);
        });
        cmd.setup();
    } catch (e) {
        logger.error('[Map] 游戏内命令注册失败: ' + e.message);
    }
}

/** 地图访问密钥 */
function getKey() {
    return MAP_KEY;
}

/** 地图输出目录 */
function getDir() {
    return MAP_DIR;
}

/** 规范化维度名 */
function normalizeDimension(dim) {
    return DIMENSIONS.indexOf(dim) >= 0 ? dim : 'overworld';
}

/** 维度输出目录 */
function getDimensionDir(dim) {
    return path.join(MAP_DIR, normalizeDimension(dim));
}

/** 是否已有可用地图 */
function hasMap(dim) {
    return fs.existsSync(path.join(getDimensionDir(dim), 'index.html'));
}

/** 读取 server.properties 中的世界名 */
function getWorldName() {
    try {
        var content = fs.readFileSync(path.join(process.cwd(), 'server.properties'), 'utf-8');
        var m = /^level-name=(.*)$/m.exec(content);
        return m ? m[1].trim() : 'Bedrock level';
    } catch (e) {
        return 'Bedrock level';
    }
}

/** 解析世界目录，配置名不存在时回退到 worlds 下第一个目录 */
function resolveWorldPath() {
    var worldsDir = path.join(process.cwd(), 'worlds');
    var candidate = path.join(worldsDir, getWorldName());
    if (fs.existsSync(candidate)) return candidate;
    try {
        var entries = fs.readdirSync(worldsDir, { withFileTypes: true }).filter(function(e) { return e.isDirectory(); });
        if (entries.length > 0) return path.join(worldsDir, entries[0].name);
    } catch (e) {}
    return null;
}

/** 追加地图渲染日志 */
function appendRenderLog(text) {
    try {
        var logPath = path.join(__dirname, '..', 'logs', 'map-render.log');
        U.ensureDir(logPath);
        fs.appendFileSync(logPath, '[' + new Date().toISOString() + '] ' + text + '\n');
    } catch (e) {}
}

/** 地图状态 */
function getStatus() {
    var dimensions = {};
    DIMENSIONS.forEach(function(dim) {
        dimensions[dim] = { hasMap: hasMap(dim) };
    });
    return {
        key: MAP_KEY,
        rendering: _rendering,
        lastRender: _lastRender,
        lastError: _lastError,
        hasMap: hasMap('overworld'),
        world: getWorldName(),
        dimensions: dimensions,
        renderStartedAt: _renderStartedAt
    };
}

/** 读取地图元数据（unmined 生成的属性） */
function getMeta(dim) {
    dim = normalizeDimension(dim);
    var properties = null;
    try {
        var propsPath = path.join(getDimensionDir(dim), 'unmined.map.properties.js');
        var content = fs.readFileSync(propsPath, 'utf-8');
        var m = /var\s+UnminedMapProperties\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(content);
        if (m) {
            var raw = (new Function('return (' + m[1] + ')'))() || {};
            properties = {
                minZoom: Number(raw.minZoom),
                maxZoom: Number(raw.maxZoom),
                defaultZoom: Number(raw.defaultZoom),
                minRegionX: Number(raw.minRegionX),
                minRegionZ: Number(raw.minRegionZ),
                maxRegionX: Number(raw.maxRegionX),
                maxRegionZ: Number(raw.maxRegionZ),
                imageFormat: raw.imageFormat || 'png',
                centerX: Number(raw.centerX) || 0,
                centerZ: Number(raw.centerZ) || 0,
                worldName: raw.worldName || getWorldName()
            };
        }
    } catch (e) {
        properties = null;
    }
    return {
        key: MAP_KEY,
        dimension: dim,
        hasMap: hasMap(dim),
        rendering: _rendering,
        lastRender: _lastRender,
        lastError: _lastError,
        world: getWorldName(),
        properties: properties
    };
}

/** 渲染来源名称 */
function sourceLabel(source) {
    return SOURCE_LABELS[source] || '手动渲染';
}

var SAVE_ERROR_RE = /already running|has not been completed|not been completed|failed/i;

/** 执行存档命令，输出包含错误时延迟重试 */
function runSaveCommand(cmd, done, attempt) {
    attempt = attempt || 0;
    var ok = false;
    var output = '';
    try {
        var result = mc.runcmdEx(cmd);
        output = String((result && result.output) || '');
        ok = !!(result && result.success) && !SAVE_ERROR_RE.test(output);
    } catch (e) {
        output = e.message || '';
    }
    if (ok) {
        if (done) done(true, output);
        return;
    }
    if (attempt >= 6) {
        if (done) done(false, output);
        return;
    }
    setTimeout(function() {
        runSaveCommand(cmd, done, attempt + 1);
    }, 3000);
}

/** 判断 save query 是否可用（与示例插件一致，只检查命令是否执行成功） */
function isSaveReady(result) {
    return !!(result && result.success);
}

var _releaseRescueTimer = null;

/** 恢复世界保存，失败时重试并在后台继续尝试 */
function releaseWorldSave(done) {
    if (!_saveHeld) {
        if (done) done(true);
        return;
    }
    var attempt = 0;
    var tryOnce = function() {
        attempt++;
        var ok = false;
        var output = '';
        try {
            var result = mc.runcmdEx('save resume');
            output = String((result && result.output) || '');
            ok = !!(result && result.success) && !/already running/i.test(output);
        } catch (e) {
            output = e.message || '';
        }
        if (ok) {
            _saveHeld = false;
            logger.info('[Map] 已恢复世界保存');
            appendRenderLog('[Map] 已恢复世界保存');
            if (done) done(true);
            return;
        }
        if (attempt >= 10) {
            logger.warn('[Map] 恢复世界保存失败，后台继续重试：' + output);
            appendRenderLog('[Map] 恢复保存失败，后台重试 ' + output);
            if (done) done(false);
            startReleaseRescue();
            return;
        }
        setTimeout(tryOnce, 5000);
    };
    tryOnce();
}

/** 后台持续尝试恢复世界保存 */
function startReleaseRescue() {
    if (_releaseRescueTimer) return;
    _releaseRescueTimer = setInterval(function() {
        if (!_saveHeld) {
            clearInterval(_releaseRescueTimer);
            _releaseRescueTimer = null;
            return;
        }
        var ok = false;
        try {
            var result = mc.runcmdEx('save resume');
            ok = !!(result && result.success) && !/already running/i.test(String(result.output || ''));
        } catch (e) {}
        if (ok) {
            _saveHeld = false;
            clearInterval(_releaseRescueTimer);
            _releaseRescueTimer = null;
            logger.info('[Map] 后台重试已恢复世界保存');
            appendRenderLog('[Map] 后台重试已恢复世界保存');
        }
    }, 15000);
}

function stopReleaseRescue() {
    if (_releaseRescueTimer) {
        clearInterval(_releaseRescueTimer);
        _releaseRescueTimer = null;
    }
}

/** 触发渲染；force 为 true 时全量重绘 */
function render(force, source) {
    source = source || 'manual';
    var label = sourceLabel(source);
    if (_rendering || _saveBusy || _saveHeld) return { ok: false, msg: '地图渲染正在进行中' };
    if (!fs.existsSync(CLI_PATH)) {
        _lastError = '未找到 unmined-cli.exe';
        appendRenderLog('[' + label + '] 未执行：' + _lastError);
        logger.warn('[Map] ' + label + '未执行：' + _lastError);
        return { ok: false, msg: _lastError };
    }
    try {
        if (_deps.isBackupRunning && _deps.isBackupRunning()) {
            var skipMsg = '服务器备份进行中，请稍后再渲染地图';
            appendRenderLog('[' + label + '] 跳过：' + skipMsg);
            logger.warn('[Map] ' + label + '跳过：' + skipMsg);
            return { ok: false, msg: skipMsg };
        }
    } catch (e) {}
    var worldPath = resolveWorldPath();
    if (!worldPath) {
        _lastError = '未找到世界目录，请检查 server.properties 的 level-name';
        appendRenderLog('[' + label + '] 未执行：' + _lastError);
        logger.warn('[Map] ' + label + '未执行：' + _lastError);
        return { ok: false, msg: _lastError };
    }
    if (/[\"&|<>^]/.test(worldPath)) {
        _lastError = '世界路径包含不支持的字符';
        appendRenderLog('[' + label + '] 未执行：' + _lastError);
        logger.warn('[Map] ' + label + '未执行：' + _lastError);
        return { ok: false, msg: _lastError };
    }

    _rendering = true;
    _saveBusy = true;
    _lastError = '';
    _renderStartedAt = Date.now();
    var startedAt = _renderStartedAt;
    DIMENSIONS.forEach(function(dim) {
        U.ensureDir(path.join(getDimensionDir(dim), 'index.html'));
    });
    appendRenderLog('[' + label + '] 开始渲染 force=' + (force ? 'true' : 'false') + ' dimensions=' + DIMENSIONS.join(',') + ' world=' + worldPath);
    logger.info('[Map] ' + label + '已开始：world=' + worldPath + '，维度 ' + DIMENSIONS.join(' / ') + (force ? '（全量重绘）' : ''));

    var pending = DIMENSIONS.length;
    var successCount = 0;
    var failures = [];

    // 渲染进程全部结束：恢复世界保存并清除状态
    var finalize = function() {
        var duration = Date.now() - startedAt;
        if (failures.length > 0) {
            _lastError = '地图渲染失败 ' + failures.join('；');
            logger.warn('[Map] ' + _lastError);
        } else {
            _lastError = '';
        }
        logger.info('[Map] ' + label + '渲染结束：成功 ' + successCount + '/' + DIMENSIONS.length + '（' + duration + 'ms）');
        appendRenderLog('[' + label + '] 渲染结束 success=' + successCount + '/' + DIMENSIONS.length + ' duration=' + duration + 'ms' + (failures.length ? '\nfailures=' + failures.join(' | ') : ''));
        releaseWorldSave(function() {
            _rendering = false;
            _saveBusy = false;
            _renderStartedAt = 0;
            if (successCount > 0) _lastRender = Date.now();
        });
    };

    var onDone = function(dim, err) {
        pending--;
        if (err) failures.push(dim + '：' + err);
        else successCount++;
        if (pending > 0) return;
        finalize();
    };

    var abortHold = function(msg) {
        _lastError = msg;
        logger.warn('[Map] ' + label + msg);
        appendRenderLog('[' + label + '] ' + msg);
        releaseWorldSave(function() {
            _rendering = false;
            _saveBusy = false;
            _renderStartedAt = 0;
        });
    };

    // 与 BDSLM 一致：先结束已有渲染进程
    try {
        system.cmd('taskkill /f /t /im unmined-cli.exe', function() {});
    } catch (e) {}

    runSaveCommand('save hold', function(held, holdOutput) {
        if (!held) {
            abortHold('无法暂停世界保存：' + holdOutput);
            return;
        }
        _saveHeld = true;
        var waited = 0;
        var timer = setInterval(function() {
            waited += 2000;
            var ready = false;
            try { ready = isSaveReady(mc.runcmdEx('save query')); } catch (e) {}
            if (!ready && waited < 120000) return;
            clearInterval(timer);
            if (!ready) {
                abortHold('等待世界保存超时');
                return;
            }
            DIMENSIONS.forEach(function(dim) {
                runCli(worldPath, force, source, startedAt, dim, onDone);
            });
        }, 2000);
    });

    return { ok: true, msg: '已开始渲染地图' };
}

/** 执行 unmined-cli 渲染（新窗口，与 BDSLM 一致） */
function runCli(worldPath, force, source, startedAt, dim, done) {
    var label = sourceLabel(source);
    var outDir = getDimensionDir(dim);
    var settings = loadSettings();
    var extra = DIMENSION_ARGS[dim] || '';
    if (settings.chunkProcessors > 0) extra += ' --chunkprocessors=' + settings.chunkProcessors;
    if (force) extra += ' --force';
    var cmd = 'start "" "' + CLI_PATH + '" web render --world="' + worldPath + '" --output="' + outDir + '" --dimension=' + dim + ' --imageformat=png --zoomin=' + ZOOM_IN + ' --zoomout=' + ZOOM_OUT + extra;

    var finish = function(code, output) {
        var duration = startedAt ? Date.now() - startedAt : 0;
        if (Number(code) === 0) {
            logger.info('[Map] ' + label + ' ' + dim + ' 已在新窗口启动（耗时 ' + duration + 'ms）');
            appendRenderLog('[' + label + '][' + dim + '] 启动成功 duration=' + duration + 'ms output=' + outDir);
            done(dim, null);
        } else {
            var detail = String(output || '').trim();
            if (detail.length > 800) detail = detail.slice(-800);
            logger.warn('[Map] ' + label + ' ' + dim + ' 启动失败（退出码 ' + code + '）' + (detail ? '：' + detail : ''));
            appendRenderLog('[' + label + '][' + dim + '] 启动失败 exit=' + code + ' duration=' + duration + 'ms\n' + detail + '\ncmd=' + cmd);
            done(dim, '退出码 ' + code + (detail ? '：' + detail : ''));
        }
    };

    logger.info('[Map] ' + label + ' ' + dim + ' 启动命令: ' + cmd);
    try {
        system.cmd(cmd, function(code, output) {
            finish(code, output);
        });
    } catch (e) {
        finish(-1, '启动渲染进程失败: ' + e.message);
    }
}
/** 维度名转 BDS 维度 ID */
function dimensionToId(dim) {
    if (dim === 'nether') return 1;
    if (dim === 'end') return 2;
    return 0;
}

var _ilandChecked = false;
var _ilandApi = null;

/** 导入 iland 导出接口，缺失时返回 null */
function importIland(name) {
    try {
        return ll.import('ILAPI_' + name);
    } catch (e) {
        return null;
    }
}

/** 懒加载 iland API */
function getIlandApi() {
    if (_ilandChecked) return _ilandApi;
    _ilandChecked = true;
    var getAllLands = importIland('GetAllLands');
    var getRange = importIland('GetRange');
    var getOwner = importIland('GetOwner');
    if (!getAllLands || !getRange || !getOwner) return null;
    _ilandApi = {
        getAllLands: getAllLands,
        getPlayerLands: importIland('GetPlayerLands'),
        getRange: getRange,
        getOwner: getOwner,
        getName: importIland('GetName'),
        getPoint: importIland('GetPoint')
    };
    return _ilandApi;
}

/**
 * 获取地标数据（家园 / 领地 / 公传）
 * options: { dimension, admin, xuid, keyword }
 */
function getLandmarks(options) {
    options = options || {};
    var dim = normalizeDimension(options.dimension);
    var dimId = dimensionToId(dim);
    var admin = !!options.admin;
    var selfXuid = String(options.xuid || '');
    var keyword = admin ? String(options.keyword || '').trim().toLowerCase() : '';
    var filterBySelf = !admin || !keyword;
    var nameOf = _deps.getPlayerName || function(xuid) { return String(xuid); };

    function matchPlayer(xuid) {
        if (!keyword) return true;
        var name = String(nameOf(xuid) || '').toLowerCase();
        if (name.indexOf(keyword) >= 0) return true;
        var uid = _deps.getPlayerUid ? String(_deps.getPlayerUid(xuid) || '') : '';
        return !!uid && uid.indexOf(keyword) >= 0;
    }

    var homes = [];
    try {
        var allHomes = (_deps.getHomes ? _deps.getHomes() : null) || {};
        Object.keys(allHomes).forEach(function(xuid) {
            if (filterBySelf && xuid !== selfXuid) return;
            if (admin && keyword && !matchPlayer(xuid)) return;
            (allHomes[xuid] || []).forEach(function(h) {
                if (Number(h.dim) !== dimId) return;
                homes.push({
                    owner: nameOf(xuid),
                    xuid: xuid,
                    name: String(h.name || ''),
                    x: Number(h.x),
                    y: Number(h.y),
                    z: Number(h.z)
                });
            });
        });
    } catch (e) {}

    var lands = [];
    var landAvailable = false;
    try {
        var api = getIlandApi();
        if (api) {
            landAvailable = true;
            var ids;
            if (filterBySelf) {
                ids = (api.getPlayerLands ? api.getPlayerLands(selfXuid) : null) || [];
            } else {
                ids = api.getAllLands() || [];
            }
            ids.forEach(function(id) {
                var range = null;
                try { range = api.getRange(id); } catch (e) { range = null; }
                if (!range || !range.posA || !range.posB) return;
                if (Number(range.dimid) !== dimId) return;
                var ownerXuid = '';
                try { ownerXuid = String(api.getOwner(id) || ''); } catch (e) {}
                if (filterBySelf && ownerXuid !== selfXuid) return;
                if (admin && keyword && !matchPlayer(ownerXuid)) return;
                var name = '';
                if (api.getName) {
                    try { name = String(api.getName(id) || ''); } catch (e) { name = ''; }
                }
                var point = null;
                if (api.getPoint) {
                    try { point = api.getPoint(id); } catch (e) { point = null; }
                }
                var x1 = Number(range.posA.x);
                var z1 = Number(range.posA.z);
                var x2 = Number(range.posB.x);
                var z2 = Number(range.posB.z);
                lands.push({
                    id: String(id),
                    name: name || String(id),
                    owner: ownerXuid ? nameOf(ownerXuid) : '',
                    xuid: ownerXuid,
                    x1: x1,
                    z1: z1,
                    x2: x2,
                    z2: z2,
                    x: point ? Number(point.x) : Math.floor((x1 + x2) / 2),
                    y: point ? Number(point.y) : 0,
                    z: point ? Number(point.z) : Math.floor((z1 + z2) / 2)
                });
            });
        }
    } catch (e) {}

    var warps = [];
    try {
        var allWarps = (_deps.getWarps ? _deps.getWarps() : null) || {};
        Object.keys(allWarps).forEach(function(name) {
            var w = allWarps[name] || {};
            if (Number(w.dim) !== dimId) return;
            warps.push({
                name: String(name),
                x: Number(w.x),
                y: Number(w.y),
                z: Number(w.z),
                cost: Number(w.cost) || 0
            });
        });
    } catch (e) {}

    return { available: landAvailable, homes: homes, lands: lands, warps: warps };
}

module.exports = {
    init: init,
    render: render,
    getStatus: getStatus,
    getKey: getKey,
    getDir: getDir,
    hasMap: hasMap,
    getSettings: getSettings,
    updateSettings: updateSettings,
    restartScheduler: restartScheduler,
    getMeta: getMeta,
    getLandmarks: getLandmarks
};
