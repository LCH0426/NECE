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

/** 显示玩家最新未读公告，弹出即标记已读 */
function showUnreadNotice(player) {
    if (!player || !_deps.getLatestUnreadNotice) return;
    var notice = null;
    try { notice = _deps.getLatestUnreadNotice(player.xuid); } catch (e) {}
    if (!notice) return;
    try { _deps.markNoticeRead(notice.id, player.xuid, player.name); } catch (e) {}
    var form = mc.newSimpleForm();
    form.setTitle('§l§6服务器公告');
    form.setContent(notice.content);
    form.addButton('§a查看历史公告');
    form.addButton('§c关闭');
    player.sendForm(form, function(p, id) {
        if (id === null) return;
        if (id === 0) showNoticeList(p);
    });
}

/** 显示历史公告列表 */
function showNoticeList(player) {
    var list = [];
    try { list = _deps.getNotices ? _deps.getNotices(50) : []; } catch (e) {}
    if (!list || list.length === 0) {
        player.tell('§e暂无公告');
        return;
    }
    var form = mc.newSimpleForm();
    form.setTitle('§l§6历史公告');
    form.setContent('共 ' + list.length + ' 条公告');
    list.forEach(function(n) {
        var preview = String(n.content || '').replace(/\n/g, ' ');
        if (preview.length > 20) preview = preview.slice(0, 20) + '...';
        form.addButton('§f' + preview);
    });
    form.addButton('§c关闭');
    player.sendForm(form, function(p, id) {
        if (id === null) return;
        if (id >= 0 && id < list.length) showNoticeDetail(p, list[id]);
    });
}

/** 显示单条公告详情 */
function showNoticeDetail(player, notice) {
    var form = mc.newSimpleForm();
    form.setTitle('§l§6公告');
    form.setContent(notice.content);
    form.addButton('§a返回列表');
    form.addButton('§c关闭');
    player.sendForm(form, function(p, id) {
        if (id === null) return;
        if (id === 0) showNoticeList(p);
    });
}

/** 注册 /notice 指令 */
function registerCommands() {
    try {
        var cmd = mc.newCommand('notice', '查看服务器公告', PermType.Any);
        cmd.overload([]);
        cmd.setCallback(function(_cmd, origin, output) {
            var player = origin.player;
            if (!player) {
                if (output && output.success) output.success('该指令仅玩家可用');
                return;
            }
            showNoticeList(player);
        });
        cmd.setup();
    } catch (e) {
        logger.error('[Notice] 指令注册失败: ' + e.message);
    }
}

module.exports = {
    init: init,
    showUnreadNotice: showUnreadNotice,
    showNoticeList: showNoticeList
};
