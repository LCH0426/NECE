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
 * NECE 公告模块
 * 进服公告弹窗、历史公告列表、notice 指令
 */

var _deps = {};

function init(deps) {
    _deps = deps || {};
    registerCommands();
}

/** 本地翻译包装 */
function t(key) {
    if (!_deps.t) return key;
    var lang = _deps.getSystemLanguage ? _deps.getSystemLanguage() : 'zh_CN';
    var args = [lang];
    for (var i = 0; i < arguments.length; i++) args.push(arguments[i]);
    return _deps.t.apply(null, args);
}

/** 格式化公告时间 */
function formatTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var pad = function(n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

/** 公告署名信息 */
function noticeMeta(notice) {
    return t('notice.meta', notice.author || t('notice.default_author'), formatTime(notice.created_at));
}

/** 公告内容摘要 */
function previewText(content, len) {
    var s = String(content || '').replace(/\s+/g, ' ');
    var max = len || 30;
    return s.length > max ? s.slice(0, max) + '...' : s;
}

/** 给单个玩家发送公告文本提醒 */
function sendNoticeText(player, notice) {
    if (!player || !notice) return;
    try {
        player.tell(t('notice.chat_prefix') + previewText(notice.content, 50) + '\n' + noticeMeta(notice) + '\n' + t('notice.chat_hint'));
    } catch (e) {}
}

/** 发布公告后通知所有在线玩家 */
function notifyPublish(notice) {
    if (!notice) return;
    var players = [];
    try { players = mc.getOnlinePlayers(); } catch (e) {}
    players.forEach(function(p) {
        sendNoticeText(p, notice);
    });
}

/** 显示公告弹窗（最新公告与历史公告共用） */
function showNoticeForm(player, notice) {
    var form = mc.newSimpleForm();
    form.setTitle(t('notice.title'));
    form.setContent(notice.content + '\n\n' + noticeMeta(notice));
    form.addButton(t('notice.btn_history'));
    form.addButton(t('notice.btn_close'));
    player.sendForm(form, function(p, id) {
        if (id === null) return;
        if (id === 0) showNoticeList(p);
    });
}

/** 显示玩家最新未读公告，弹出即标记已读 */
function showUnreadNotice(player) {
    if (!player || !_deps.getLatestUnreadNotice) return;
    var notice = null;
    try { notice = _deps.getLatestUnreadNotice(player.xuid); } catch (e) {}
    if (!notice) return;
    try { _deps.markNoticeRead(notice.id, player.xuid, player.name); } catch (e) {}
    sendNoticeText(player, notice);
    showNoticeForm(player, notice);
}

/** 显示最新公告（/notice 指令使用，可选标记已读） */
function showLatestNotice(player, markRead) {
    if (!player) return;
    var list = [];
    try { list = _deps.getNotices ? _deps.getNotices(1) : []; } catch (e) {}
    if (!list || list.length === 0) {
        player.tell(t('notice.empty'));
        return;
    }
    var notice = list[0];
    if (markRead) {
        try { _deps.markNoticeRead(notice.id, player.xuid, player.name); } catch (e) {}
    }
    showNoticeForm(player, notice);
}

/** 显示历史公告列表 */
function showNoticeList(player) {
    var list = [];
    try { list = _deps.getNotices ? _deps.getNotices(50) : []; } catch (e) {}
    if (!list || list.length === 0) {
        player.tell(t('notice.empty'));
        return;
    }
    var form = mc.newSimpleForm();
    form.setTitle(t('notice.history_title'));
    form.setContent(t('notice.history_count', list.length));
    list.forEach(function(n) {
        var preview = String(n.content || '').replace(/\n/g, ' ');
        if (preview.length > 20) preview = preview.slice(0, 20) + '...';
        var dateStr = formatTime(n.created_at).split(' ')[0];
        form.addButton('§7[' + dateStr + '] §f' + preview);
    });
    form.addButton(t('notice.btn_close'));
    player.sendForm(form, function(p, id) {
        if (id === null) return;
        if (id >= 0 && id < list.length) showNoticeDetail(p, list[id]);
    });
}

/** 显示单条公告详情 */
function showNoticeDetail(player, notice) {
    var form = mc.newSimpleForm();
    form.setTitle(t('notice.detail_title'));
    form.setContent(notice.content + '\n\n' + noticeMeta(notice));
    form.addButton(t('notice.btn_back'));
    form.addButton(t('notice.btn_close'));
    player.sendForm(form, function(p, id) {
        if (id === null) return;
        if (id === 0) showNoticeList(p);
    });
}

/** 注册 /notice 指令 */
function registerCommands() {
    try {
        var cmd = mc.newCommand('notice', t('notice.cmd_desc'), PermType.Any);
        cmd.overload([]);
        cmd.setCallback(function(_cmd, origin, output) {
            var player = origin.player;
            if (!player) {
                if (output && output.success) output.success(t('notice.player_only'));
                return;
            }
            showLatestNotice(player, true);
        });
        cmd.setup();
    } catch (e) {
        logger.error('[Notice] 指令注册失败: ' + e.message);
    }
}

module.exports = {
    init: init,
    showUnreadNotice: showUnreadNotice,
    showLatestNotice: showLatestNotice,
    showNoticeList: showNoticeList,
    notifyPublish: notifyPublish
};
