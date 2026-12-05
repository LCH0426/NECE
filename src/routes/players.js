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
 * NECE 玩家管理路由模块
 * 提供在线玩家查询、踢出、经济操作、弹窗、玩家列表/详情、排行、系统统计、游戏模式修改等API
 */

/** 将离开时间（时间戳或旧格式字符串）统一转为时间戳 */
function toTimestamp(value) {
    if (value === undefined || value === null || value === '') return 0;
    if (typeof value === 'number') return isFinite(value) ? value : 0;
    const str = String(value);
    if (/^\d+$/.test(str)) return Number(str);
    const m = str.match(/^(\d{4})[.\-/](\d{2})[.\-/](\d{2})[.\-/ ](\d{2})[.:](\d{2})[.:](\d{2})$/);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime();
    return 0;
}

function registerRoutes(router, d) {
    const debugModule = require('../debug');

    // 用 items.json 中的中文名和贴图补全物品信息
    function enrichItems(items, itemsMap) {
        if (!items || !itemsMap) return items || [];
        for (let i = 0; i < items.length; i++) {
            const it = items[i];
            const shortId = (it.type || '').replace(/^minecraft:/, '');
            const info = itemsMap[shortId];
            if (info) {
                if (info.name) it.name = info.name;
                if (info.texture) it.image = info.texture;
            }
            if (!it.image) it.image = '';
        }
        return items;
    }

    // BDS白名单文件路径
    const ALLOWLIST_PATH = d.pathModule.join(process.cwd(), 'allowlist.json');

    function readAllowlist() {
        try {
            if (d.fs.existsSync(ALLOWLIST_PATH)) {
                let content = d.fs.readFileSync(ALLOWLIST_PATH, 'utf-8');
                let list = JSON.parse(content);
                if (!Array.isArray(list)) return [];
                return list;
            }
            return [];
        } catch (e) {
            logger.error('[Web] 读取白名单失败');
            return [];
        }
    }

    // 获取不在白名单中的玩家列表（玩家ID、余额、游戏时长、上次登录）
    router.get('/players/not-in-allowlist', d.adminAuth, function(req, res) {
        try {
            let allow = readAllowlist();
            let allowXuid = {};
            let allowName = {};
            for (let i = 0; i < allow.length; i++) {
                let item = allow[i];
                if (item.xuid) allowXuid[String(item.xuid)] = true;
                if (item.name) allowName[String(item.name).toLowerCase()] = true;
            }

            let all = d.database.getAllPlayerDataSQL();
            let keys = Object.keys(all);
            let list = [];
            for (let i = 0; i < keys.length; i++) {
                let xuid = keys[i];
                let p = all[xuid];
                let pName = p.name || '';
                if (allowXuid[xuid]) continue;
                if (pName && allowName[pName.toLowerCase()]) continue;
                let balance = 0;
                try { balance = d.economyFunctions.getPlayerMoneyByXuid(xuid) || 0; } catch (e) { balance = 0; }
                let playTime = (p.count && typeof p.count.playTime === 'number') ? p.count.playTime : 0;
                list.push({
                    xuid: xuid,
                    name: pName || xuid,
                    uid: p.uid || 0,
                    balance: balance,
                    playTime: playTime,
                    lastLogin: p.leavetime || '',
                    registerTime: p.registerTime || ''
                });
            }

            let search = (req.query.search || '').trim().toLowerCase();
            if (search) {
                list = list.filter(function(item) {
                    return item.name.toLowerCase().indexOf(search) !== -1 ||
                           item.xuid.indexOf(search) !== -1 ||
                           String(item.uid).indexOf(search) !== -1;
                });
            }

            let page = parseInt(req.query.page) || 1;
            let pageSize = parseInt(req.query.pageSize) || 20;
            let total = list.length;
            let totalPages = Math.ceil(total / pageSize);
            let start = (page - 1) * pageSize;
            const paged = list.slice(start, start + pageSize);

            res.json({
                code: 200,
                data: {
                    list: paged,
                    pagination: { page: page, pageSize: pageSize, total: total, totalPages: totalPages }
                }
            });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取不在白名单玩家失败: ' + e.message});
        }
    });

    // 批量删除玩家全部数据（无验证码，需前端确认框）
    router.post('/players/delete-batch', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let xuids = Array.isArray(req.body.xuids) ? req.body.xuids : [];
            if (xuids.length === 0) {
                return res.status(400).json({ code: 400, msg: '缺少待删除玩家列表' });
            }
            let results = [];
            let successCount = 0;
            let failCount = 0;
            for (let i = 0; i < xuids.length; i++) {
                let xuid = String(xuids[i] || '').trim();
                if (!xuid) {
                    failCount++;
                    results.push({ xuid: xuid, name: xuid, success: false, error: 'XUID无效' });
                    continue;
                }
                let playerData = d.database.getPlayerDataSQL(xuid);
                if (!playerData) {
                    failCount++;
                    results.push({ xuid: xuid, name: xuid, success: false, error: '玩家数据不存在' });
                    continue;
                }
                let playerName = playerData.name || xuid;
                try {
                    // 清空玩家余额（LLMoney）
                    if (d.money) {
                        try {
                            let balance = d.money.get(xuid) || 0;
                            if (balance > 0) {
                                if (d.economyFunctions && d.economyFunctions.reducePlayerMoneyByXuid) {
                                    d.economyFunctions.reducePlayerMoneyByXuid(xuid, balance, '批量删除玩家数据');
                                } else {
                                    d.money.reduce(xuid, balance);
                                }
                            }
                        } catch (e) {}
                    }
                    // 删除玩家核心数据
                    d.database.deletePlayerDataSQL(xuid);
                    d.database.deletePlayerSettingsSQL(xuid);
                    d.database.deleteDeathPointsSQL(xuid);
                    d.database.deleteFriendsSQL(xuid);
                    d.database.deleteFriendRequestsSQL(xuid);
                    d.database.deleteMessagesSQL(xuid);
                    d.database.deleteHomesSQL(xuid);
                    d.database.deletePlayerInventorySQL(xuid);
                    // 从公会中移除玩家
                    try {
                        let guild = d.database.getGuildByPlayer(xuid);
                        if (guild) d.database.removeGuildMember(xuid);
                    } catch (e) {}
                    // 从内存中移除
                    if (d.getPlayerData && d.getPlayerData().players) {
                        delete d.getPlayerData().players[xuid];
                    }
                    successCount++;
                    results.push({ xuid: xuid, name: playerName, success: true });
                } catch (e) {
                    failCount++;
                    results.push({ xuid: xuid, name: playerName, success: false, error: e.message });
                }
            }
            d.logStore.append('admin.player_data_batch_delete', { admin: req.user.uid, ip: d.getClientIp(req), target: '不在白名单玩家', detail: '共' + xuids.length + '人，成功' + successCount + '人' });
            res.json({ code: 200, data: { total: xuids.length, successCount: successCount, failCount: failCount, results: results } });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '批量删除玩家失败: ' + e.message});
        }
    });

    // 获取当前在线玩家列表
    router.get('/players/online', d.adminAuth, function(req, res) {
        try {
            let onlinePlayers = d.mc.getOnlinePlayers();
            let players = onlinePlayers.map(function(p) {
                let balance = 0;
                try { balance = d.economyFunctions.getPlayerMoneyByXuid(p.xuid); } catch (e) { balance = 0; }

                let ip = '';
                let ping = 0;
                let os = '';
                try {
                    let device = p.getDevice();
                    if (device) {
                        ip = device.ip || '';
                        ping = device.avgPing || 0;
                        os = device.os || '';
                    }
                } catch (e) {}

                // 从持久化数据获取上次记录的IP
                let lastIp = '';
                try {
                    const pd = d.getPlayerData();
                    if (pd && pd.players && pd.players[p.xuid]) {
                        lastIp = pd.players[p.xuid].lastIp || '';
                    }
                } catch (e) {}

                let isBanned = false;
                try { isBanned = d.banModule.isPlayerBanned(p.xuid, ip); } catch (e) {}
                let activeTitle = '萌新';
                try { activeTitle = d.chatModule.getPlayerActiveTitle(p.xuid); } catch (e) {}

                let position = null;
                try {
                    const pos = p.pos;
                    if (pos) {
                        position = {
                            x: Number(pos.x),
                            y: Number(pos.y),
                            z: Number(pos.z),
                            dimid: Number(pos.dimid)
                        };
                    }
                } catch (e) { position = null; }

                return {
                    name: p.name,
                    realName: p.realName || p.name,
                    xuid: p.xuid,
                    uuid: p.uuid || '',
                    ip: ip,
                    lastIp: lastIp,
                    dimension: p.dimension || 0,
                    position: position,
                    balance: balance,
                    isBanned: isBanned,
                    activeTitle: activeTitle,
                    gameMode: p.gameMode || 0,
                    ping: ping,
                    os: os
                };
            });

            res.json({ code: 200, data: { players: players, count: players.length } });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取在线玩家失败: ' + e.message});
        }
    });

    // 踢出指定玩家
    router.post('/players/kick', d.adminAuth, d.writeLimiter, function(req, res) {
        let xuid = req.body.xuid;
        let reason = req.body.reason || '';

        if (!xuid) {
            return res.status(400).json({ code: 400, msg: '缺少xuid参数' });
        }

        try {
            let player = d.mc.getPlayer(xuid);
            if (!player) {
                return res.status(404).json({ code: 404, msg: '玩家不在线' });
            }

            const kickReason = reason || '被管理员踢出';
            let playerName = player.name;
            player.kick(kickReason);

            d.logStore.append('admin.kick', { admin: req.user.uid, ip: d.getClientIp(req), target: playerName + '(' + xuid + ')', detail: '原因: ' + kickReason });

            res.json({ code: 200, msg: '已踢出玩家 ' + playerName });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '踢出玩家失败: ' + e.message});
        }
    });

    // 管理员经济操作：增加/减少/设置玩家余额，操作后通知在线玩家
    router.post('/players/money', d.adminAuth, d.writeLimiter, function(req, res) {
        let xuid = req.body.xuid;
        let action = req.body.action;
        let amount = req.body.amount;

        function logMoneyFailure(reason, detail) {
            d.logStore.append('admin.economy_operation_failed', {
                admin: req.user ? String(req.user.uid) : '',
                ip: d.getClientIp(req),
                target: String(xuid || ''),
                attempted_action: String(action || ''),
                amount: Number(amount),
                reason: reason,
                detail: detail || ''
            }, 'warn');
        }

        if (!xuid || !action || amount === undefined) {
            logMoneyFailure('missing_params');
            return res.status(400).json({ code: 400, msg: '缺少必要参数 (xuid, action, amount)' });
        }

        const intAmount = Math.floor(Number(amount));
        if (isNaN(intAmount) || intAmount <= 0) {
            logMoneyFailure('invalid_amount');
            return res.status(400).json({ code: 400, msg: '金额必须为正整数' });
        }

        try {
            const eco = d.economyFunctions;
            if (!eco) {
                logMoneyFailure('economy_unavailable');
                return res.status(500).json({ code: 500, msg: '经济系统未加载' });
            }

            const beforeBalance = eco.getPlayerMoneyByXuid(xuid);
            let success = false;
            const reason = '管理员操作(' + (req.user ? req.user.uid : 'unknown') + ')';
            const playerName = d.getPlayerName ? d.getPlayerName(xuid) : xuid;

            if (action === 'add') {
                success = eco.addPlayerMoneyByXuid(xuid, intAmount, reason, true);
            } else if (action === 'reduce') {
                if (eco.reducePlayerMoneyByXuid) {
                    success = eco.reducePlayerMoneyByXuid(xuid, intAmount, reason, true);
                } else {
                    // 兼容旧注入：优先使用 set，避免用 add 传负数被 LegacyMoney 拒绝
                    const currentBal = eco.getPlayerMoneyByXuid(xuid);
                    if (currentBal < intAmount) {
                        logMoneyFailure('insufficient_balance', 'current=' + currentBal);
                        return res.status(400).json({ code: 400, msg: '玩家余额不足，当前余额: ' + currentBal });
                    }
                    if (d.money && typeof d.money.set === 'function') {
                        success = d.money.set(xuid, currentBal - intAmount);
                    } else {
                        success = eco.addPlayerMoneyByXuid(xuid, -intAmount, reason, true);
                    }
                }
            } else if (action === 'set') {
                if (d.money && typeof d.money.set === 'function') {
                    success = d.money.set(xuid, intAmount);
                } else {
                    const currentBalance = eco.getPlayerMoneyByXuid(xuid);
                    const diff = intAmount - currentBalance;
                    if (diff > 0) {
                        success = eco.addPlayerMoneyByXuid(xuid, diff, reason, true);
                    } else if (diff < 0) {
                        if (eco.reducePlayerMoneyByXuid) {
                            success = eco.reducePlayerMoneyByXuid(xuid, -diff, reason, true);
                        } else {
                            success = eco.addPlayerMoneyByXuid(xuid, diff, reason, true);
                        }
                    } else {
                        // 金额相同，无需操作
                        success = true;
                    }
                }
            } else {
                logMoneyFailure('invalid_action');
                return res.status(400).json({ code: 400, msg: '无效操作，支持: add, reduce, set' });
            }

            if (success) {
                const afterBalance = eco.getPlayerMoneyByXuid(xuid);
                let playerName = d.getPlayerName(xuid);
                const diffAmount = afterBalance - beforeBalance;

                if (diffAmount !== 0) {
                    d.logStore.append(diffAmount > 0 ? 'economy.add' : 'economy.reduce', {
                        action: diffAmount > 0 ? 'add' : 'reduce',
                        player: playerName,
                        xuid: String(xuid),
                        amount: Math.abs(diffAmount),
                        balance: afterBalance,
                        reason: reason
                    });
                }

                const actionNames = { add: '增加', reduce: '减少', set: '设置' };
                d.logStore.append('admin.economy_operation', { admin: req.user.uid, ip: d.getClientIp(req), target: playerName + '(' + xuid + ')', detail: actionNames[action] + ' ' + intAmount + ' (余额: ' + beforeBalance + ' -> ' + afterBalance + ')' });
                d.logStore.flush();

                // 玩家在线时发送Toast通知余额变动
                try {
                    let targetPlayer = d.mc.getPlayer(xuid);
                    if (targetPlayer) {
                        const diff = afterBalance - beforeBalance;
                        const sign = diff >= 0 ? '+' : '';
                        const currencyName = d.getCurrencyName();
                        const sourceMap = { add: '管理员增加', reduce: '管理员减少', set: '管理员设置' };
                        targetPlayer.sendToast(sourceMap[action] || '管理员操作', sign + diff + currencyName);
                    }
                } catch (e) {}

                res.json({
                    code: 200,
                    msg: '操作成功',
                    data: { xuid: xuid, name: playerName, action: action, amount: intAmount, before: beforeBalance, after: afterBalance }
                });
            } else {
                logMoneyFailure('operation_rejected');
                res.status(500).json({ code: 500, msg: '经济操作失败，余额可能不足' });
            }
        } catch (e) {
            logMoneyFailure('exception', e.message);
            res.status(500).json({ code: 500, msg: '经济操作失败: ' + e.message});
        }
    });

    // 向指定在线玩家发送弹窗消息
    router.post('/players/popup', d.adminAuth, d.writeLimiter, function(req, res) {
        let xuid = req.body.xuid;
        let content = req.body.content;

        if (!xuid) {
            return res.status(400).json({ code: 400, msg: '缺少xuid参数' });
        }

        if (!content || !content.trim()) {
            return res.status(400).json({ code: 400, msg: '消息内容不能为空' });
        }

        if (content.length > 1000) {
            return res.status(400).json({ code: 400, msg: '消息内容不能超过1000字符' });
        }

        try {
            let player = d.mc.getPlayer(xuid);
            if (!player) {
                return res.status(404).json({ code: 404, msg: '玩家不在线' });
            }

            let playerName = player.name;

            const form = d.mc.newSimpleForm();
            form.setTitle('管理员远程消息');
            form.setContent(content.trim());
            form.addButton('关闭');
            player.sendForm(form, function() {});

            d.logStore.append('admin.popup_send', { admin: req.user.uid, ip: d.getClientIp(req), target: playerName + '(' + xuid + ')', detail: '内容: ' + content.trim() });

            res.json({ code: 200, msg: '弹窗已发送给 ' + playerName });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '发送弹窗失败: ' + e.message});
        }
    });

    // 获取全量玩家列表
    router.get('/players', d.adminAuth, function(req, res) {
        try {
            let playerData = d.getPlayerData();
            if (!playerData || !playerData.players) {
                return res.status(500).json({ code: 500, msg: '无法读取玩家数据' });
            }

            let page = parseInt(req.query.page) || 1;
            let pageSize = parseInt(req.query.pageSize) || 20;
            let search = (req.query.search || '').trim().toLowerCase();
            let sortField = String(req.query.sort || 'uid');
            let sortOrder = String(req.query.order || 'asc') === 'desc' ? 'desc' : 'asc';

            let playerList = [];
            let players = playerData.players;

            // 按名称、UID或XUID模糊匹配搜索
            Object.keys(players).forEach(function(xuid) {
                let p = players[xuid];
                const matchSearch = !search ||
                    (p.name && p.name.toLowerCase().indexOf(search) !== -1) ||
                    (String(p.uid) && String(p.uid).indexOf(search) !== -1) ||
                    xuid.toLowerCase().indexOf(search) !== -1;

                if (matchSearch) {
                    playerList.push({
                        uid: p.uid,
                        name: p.name || '',
                        xuid: xuid,
                        registerTime: p.registerTime || '',
                        playTime: (p.count && p.count.playTime) || 0,
                        vipExpire: (p.vipdata && p.vipdata.expireTime) || 0,
                        lastIp: p.lastIp || '',
                        platform: p.platform || '',
                        lastLogin: toTimestamp(p.leavetime)
                    });
                }
            });

            if (sortField === 'lastLogin') {
                playerList.sort(function(a, b) { return a.lastLogin - b.lastLogin; });
            } else {
                playerList.sort(function(a, b) { return a.uid - b.uid; });
            }
            if (sortOrder === 'desc') playerList.reverse();

            let total = playerList.length;
            let totalPages = Math.ceil(total / pageSize);
            let start = (page - 1) * pageSize;
            const end = start + pageSize;
            let pagedPlayers = playerList.slice(start, end);

            // 只对当前页的玩家获取余额、在线状态、封禁状态和称号
            pagedPlayers.forEach(function(p) {
                try { p.balance = d.economyFunctions.getPlayerMoneyByXuid(p.xuid); } catch (e) { p.balance = 0; }
                try { p.isOnline = !!d.mc.getPlayer(p.xuid); } catch (e) { p.isOnline = false; }
                try { p.isBanned = d.banModule.isPlayerBanned(p.xuid, p.lastIp); } catch (e) { p.isBanned = false; }
                try { p.activeTitle = d.chatModule.getPlayerActiveTitle(p.xuid); } catch (e) { p.activeTitle = ''; }
            });

            res.json({
                code: 200,
                data: {
                    players: pagedPlayers,
                    pagination: { page: page, pageSize: pageSize, total: total, totalPages: totalPages }
                }
            });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取玩家列表失败: ' + e.message});
        }
    });

    // 玩家UID排行
    router.get('/players/rank/uid', d.adminAuth, function(req, res) {
        try {
            let playerData = d.getPlayerData();
            if (!playerData || !playerData.players) {
                return res.status(500).json({ code: 500, msg: '无法读取玩家数据' });
            }

            let page = parseInt(req.query.page) || 1;
            let pageSize = parseInt(req.query.pageSize) || 20;
            let order = (req.query.order || 'asc').toLowerCase();

            let playerList = [];
            let players = playerData.players;

            Object.keys(players).forEach(function(xuid) {
                let p = players[xuid];
                playerList.push({
                    uid: p.uid,
                    name: p.name || '',
                    xuid: xuid,
                    registerTime: p.registerTime || '',
                    playTime: (p.count && p.count.playTime) || 0,
                    lastLogin: toTimestamp(p.leavetime)
                });
            });

            if (order === 'desc') {
                playerList.sort(function(a, b) { return b.uid - a.uid; });
            } else {
                playerList.sort(function(a, b) { return a.uid - b.uid; });
            }

            let total = playerList.length;
            let totalPages = Math.ceil(total / pageSize);
            let start = (page - 1) * pageSize;
            let pagedPlayers = playerList.slice(start, start + pageSize);

            // 只对当前页的玩家获取余额、封禁状态和称号
            pagedPlayers.forEach(function(p) {
                try { p.balance = d.economyFunctions.getPlayerMoneyByXuid(p.xuid); } catch (e) { p.balance = 0; }
                try { p.isBanned = d.banModule.isPlayerBanned(p.xuid, p.lastIp); } catch (e) { p.isBanned = false; }
                try { p.activeTitle = d.chatModule.getPlayerActiveTitle(p.xuid); } catch (e) { p.activeTitle = ''; }
            });

            res.json({
                code: 200,
                data: {
                    players: pagedPlayers,
                    sort: { field: 'uid', order: order },
                    pagination: { page: page, pageSize: pageSize, total: total, totalPages: totalPages }
                }
            });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取UID排行失败: ' + e.message});
        }
    });

    // 玩家在线时间排行
    router.get('/players/rank/playtime', d.adminAuth, function(req, res) {
        try {
            let playerData = d.getPlayerData();
            if (!playerData || !playerData.players) {
                return res.status(500).json({ code: 500, msg: '无法读取玩家数据' });
            }

            let page = parseInt(req.query.page) || 1;
            let pageSize = parseInt(req.query.pageSize) || 20;
            let order = (req.query.order || 'desc').toLowerCase();

            let playerList = [];
            let players = playerData.players;

            Object.keys(players).forEach(function(xuid) {
                let p = players[xuid];
                playerList.push({
                    uid: p.uid,
                    name: p.name || '',
                    xuid: xuid,
                    playTime: (p.count && p.count.playTime) || 0,
                    registerTime: p.registerTime || '',
                    lastLogin: toTimestamp(p.leavetime)
                });
            });

            if (order === 'asc') {
                playerList.sort(function(a, b) { return a.playTime - b.playTime; });
            } else {
                playerList.sort(function(a, b) { return b.playTime - a.playTime; });
            }

            let total = playerList.length;
            let totalPages = Math.ceil(total / pageSize);
            let start = (page - 1) * pageSize;
            let pagedPlayers = playerList.slice(start, start + pageSize);

            // 只对当前页的玩家获取余额、封禁状态和称号
            pagedPlayers.forEach(function(p) {
                try { p.balance = d.economyFunctions.getPlayerMoneyByXuid(p.xuid); } catch (e) { p.balance = 0; }
                try { p.isBanned = d.banModule.isPlayerBanned(p.xuid, p.lastIp); } catch (e) { p.isBanned = false; }
                try { p.activeTitle = d.chatModule.getPlayerActiveTitle(p.xuid); } catch (e) { p.activeTitle = ''; }
            });

            res.json({
                code: 200,
                data: {
                    players: pagedPlayers,
                    sort: { field: 'playTime', order: order },
                    pagination: { page: page, pageSize: pageSize, total: total, totalPages: totalPages }
                }
            });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取在线时间排行失败: ' + e.message});
        }
    });

    // 玩家余额排行
    router.get('/players/rank/balance', d.adminAuth, function(req, res) {
        try {
            let playerData = d.getPlayerData();
            if (!playerData || !playerData.players) {
                return res.status(500).json({ code: 500, msg: '无法读取玩家数据' });
            }

            let page = parseInt(req.query.page) || 1;
            let pageSize = parseInt(req.query.pageSize) || 20;
            let order = (req.query.order || 'desc').toLowerCase();

            // 复用 monitoring 模块的余额排行缓存
            const cachedList = d.monitoring.getFullBalanceRank(order);
            const players = playerData.players;

            // 合并缓存的余额数据与玩家详情
            const playerList = cachedList.map(function(item) {
                const p = players[item.xuid] || {};
                return {
                    uid: p.uid || 0,
                    name: item.name || p.name || '',
                    xuid: item.xuid,
                    balance: item.balance,
                    playTime: (p.count && p.count.playTime) || 0,
                    registerTime: p.registerTime || '',
                    lastLogin: toTimestamp(p.leavetime)
                };
            });

            let total = playerList.length;
            let totalPages = Math.ceil(total / pageSize);
            let start = (page - 1) * pageSize;
            const pagedPlayers = playerList.slice(start, start + pageSize);

            // 添加封禁状态和称号
            pagedPlayers.forEach(function(p) {
                try { p.isBanned = d.banModule.isPlayerBanned(p.xuid, p.lastIp); } catch (e) { p.isBanned = false; }
                try { p.activeTitle = d.chatModule.getPlayerActiveTitle(p.xuid); } catch (e) { p.activeTitle = ''; }
            });

            res.json({
                code: 200,
                data: {
                    players: pagedPlayers,
                    sort: { field: 'balance', order: order },
                    pagination: { page: page, pageSize: pageSize, total: total, totalPages: totalPages }
                }
            });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取余额排行失败: ' + e.message});
        }
    });

    // 获取指定玩家详情
    router.get('/players/:xuid', d.auth, function(req, res) {
        try {
            let xuid = req.params.xuid;
            // 权限：管理员可查任何人，普通用户仅可查本人
            const isAdmin = d.database.isAdmin(req.user.uid);
            if (!isAdmin && d.getXuidByUid(req.user.uid) !== xuid) {
                return res.status(403).json({ code: 403, msg: '无权限查看该玩家' });
            }
            let playerData = d.getPlayerData();

            if (!playerData || !playerData.players || !playerData.players[xuid]) {
                return res.status(404).json({ code: 404, msg: '玩家不存在' });
            }

            const pData = playerData.players[xuid];
            let balance = 0;
            try { balance = d.economyFunctions.getPlayerMoneyByXuid(xuid); } catch (e) { balance = 0; }

            // 玩家在线时附加实时设备和位置信息
            let isOnline = false;
            let onlineInfo = null;
            try {
                const onlinePlayer = d.mc.getPlayer(xuid);
                if (onlinePlayer) {
                    isOnline = true;
                    let deviceIp = '';
                    let devicePing = 0;
                    let deviceOs = '';
                    try {
                        const device = onlinePlayer.getDevice();
                        if (device) {
                            deviceIp = device.ip || '';
                            devicePing = device.avgPing || 0;
                            deviceOs = device.os || '';
                        }
                    } catch (e) {}
                    onlineInfo = {
                        ip: deviceIp,
                        dimension: onlinePlayer.dimension || 0,
                        position: onlinePlayer.pos || null,
                        gameMode: onlinePlayer.gameMode || 0,
                        ping: devicePing,
                        os: deviceOs
                    };
                }
            } catch (e) {}

            // 封禁状态和称号
            let isBanned = false;
            try { isBanned = d.banModule.isPlayerBanned(xuid, pData.lastIp); } catch (e) {}
            let activeTitle = '萌新';
            try { activeTitle = d.chatModule.getPlayerActiveTitle(xuid); } catch (e) {}

            res.json({
                code: 200,
                data: {
                    uid: pData.uid,
                    name: pData.name || '',
                    xuid: xuid,
                    uuid: pData.uuid || '',
                    registerTime: pData.registerTime || '',
                    balance: balance,
                    isOnline: isOnline,
                    isBanned: isBanned,
                    activeTitle: activeTitle,
                    onlineInfo: onlineInfo,
                    lastIp: pData.lastIp || '',
                    platform: pData.platform || '',
                    playerData: pData
                }
            });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取玩家详情失败: ' + e.message});
        }
    });

    // 连锁挖矿套餐默认配置（配置缺失时兜底）
    const DEFAULT_CHAIN_PLANS = {
        free: { dailyLimit: 1000, price: 0, duration: 0 },
        lite: { dailyLimit: 2000, price: 7000, duration: 7 },
        standard: { dailyLimit: 5000, price: 20000, duration: 7 },
        pro: { dailyLimit: 8000, price: 25000, duration: 7 },
        max: { dailyLimit: 50000, price: 500000, duration: 7 }
    };

    function getChainPlanConfig() {
        try {
            const cfg = d.getConfig && d.getConfig();
            const chain = cfg ? cfg.get('chain', {}) : null;
            if (chain && chain.plans && Object.keys(chain.plans).length > 0) return chain.plans;
        } catch (e) {}
        return DEFAULT_CHAIN_PLANS;
    }

    // 获取玩家连锁挖矿套餐
    router.get('/players/:xuid/chain-plan', d.adminAuth, function(req, res) {
        try {
            const xuid = String(req.params.xuid || '');
            const pd = d.getPlayerData();
            if (!pd || !pd.players || !pd.players[xuid]) {
                return res.status(404).json({ code: 404, msg: '玩家不存在' });
            }
            const planData = pd.players[xuid].chainPlan || {};
            res.json({
                code: 200,
                data: {
                    plan: planData.plan || 'free',
                    expireTime: planData.expireTime || 0,
                    dailyUsed: planData.dailyUsed || 0,
                    lastResetDate: planData.lastResetDate || '',
                    plans: getChainPlanConfig()
                }
            });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取套餐信息失败: ' + e.message });
        }
    });

    // 发放 / 升级 / 延长玩家连锁挖矿套餐
    router.post('/players/:xuid/chain-plan', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            const xuid = String(req.params.xuid || '');
            const pd = d.getPlayerData();
            if (!pd || !pd.players || !pd.players[xuid]) {
                return res.status(404).json({ code: 404, msg: '玩家不存在' });
            }
            const body = req.body || {};
            const action = String(body.action || '');
            const DAY_MS = 24 * 60 * 60 * 1000;
            const VALID_PLANS = ['lite', 'standard', 'pro', 'max', 'ultra'];
            let days = Math.floor(Number(body.days));
            if (!isFinite(days)) days = 0;

            const old = pd.players[xuid].chainPlan || {};
            const planData = {
                plan: old.plan || 'free',
                expireTime: old.expireTime || 0,
                dailyUsed: old.dailyUsed || 0,
                lastResetDate: old.lastResetDate || ''
            };

            let targetPlan = planData.plan;
            if (action === 'grant' || action === 'upgrade') {
                targetPlan = String(body.plan || '');
                if (VALID_PLANS.indexOf(targetPlan) === -1) {
                    return res.status(400).json({ code: 400, msg: '无效的套餐类型' });
                }
                if (targetPlan !== 'ultra' && (days < 1 || days > 3650)) {
                    return res.status(400).json({ code: 400, msg: '天数需在 1-3650 之间' });
                }
                planData.plan = targetPlan;
                planData.expireTime = targetPlan === 'ultra' ? 0 : Date.now() + days * DAY_MS;
            } else if (action === 'extend') {
                if (planData.plan === 'free') {
                    return res.status(400).json({ code: 400, msg: '当前为 Free 套餐，请先发放套餐' });
                }
                if (planData.plan === 'ultra') {
                    return res.status(400).json({ code: 400, msg: 'Ultra 套餐永久有效，无需延长' });
                }
                if (days < 1 || days > 3650) {
                    return res.status(400).json({ code: 400, msg: '天数需在 1-3650 之间' });
                }
                const base = planData.expireTime > Date.now() ? planData.expireTime : Date.now();
                planData.expireTime = base + days * DAY_MS;
                targetPlan = planData.plan;
            } else {
                return res.status(400).json({ code: 400, msg: '无效的操作类型' });
            }

            pd.players[xuid].chainPlan = planData;
            d.database.setPlayerDataSQL(xuid, pd.players[xuid]);

            let mailSent = false;
            const mailContent = String(body.mailContent || '').trim().slice(0, 2000);
            if (body.sendMail && mailContent && d.mailApi && d.mailApi.sendSystemMail) {
                try {
                    d.mailApi.sendSystemMail(xuid, mailContent);
                    mailSent = true;
                } catch (e) {
                    logger.warn('[Web] 套餐变更邮件发送失败: ' + e.message);
                }
            }

            d.logStore.append('admin.chain_plan_update', {
                admin: req.user.uid,
                ip: d.getClientIp(req),
                target: xuid,
                detail: action + ' plan=' + targetPlan + ' days=' + days + ' mail=' + mailSent
            });

            res.json({
                code: 200,
                msg: '套餐已更新',
                data: {
                    plan: planData.plan,
                    expireTime: planData.expireTime,
                    dailyUsed: planData.dailyUsed,
                    mailSent: mailSent
                }
            });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '更新套餐失败: ' + e.message });
        }
    });

    // 修改在线玩家游戏模式
    router.put('/players/:xuid/gamemode', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let xuid = req.params.xuid;
            const mode = req.body.mode;

            // 模式别名映射：支持全名、缩写、数字ID
            const MODE_MAP = {
                'survival': { cmd: 'survival', name: '生存', id: 0 },
                's': { cmd: 'survival', name: '生存', id: 0 },
                '0': { cmd: 'survival', name: '生存', id: 0 },
                'creative': { cmd: 'creative', name: '创造', id: 1 },
                'c': { cmd: 'creative', name: '创造', id: 1 },
                '1': { cmd: 'creative', name: '创造', id: 1 },
                'adventure': { cmd: 'adventure', name: '冒险', id: 2 },
                'a': { cmd: 'adventure', name: '冒险', id: 2 },
                '2': { cmd: 'adventure', name: '冒险', id: 2 },
                'spectator': { cmd: 'spectator', name: '旁观', id: 6 },
                'sp': { cmd: 'spectator', name: '旁观', id: 6 },
                '6': { cmd: 'spectator', name: '旁观', id: 6 }
            };

            const modeStr = String(mode).toLowerCase();
            const modeInfo = MODE_MAP[modeStr];
            if (!modeInfo) {
                return res.status(400).json({ code: 400, msg: '无效的游戏模式，可选值: survival(生存), creative(创造), adventure(冒险), spectator(旁观)' });
            }

            const player = d.mc.getPlayer(xuid);
            if (!player) {
                return res.status(404).json({ code: 404, msg: '玩家不在线' });
            }

            let playerName = player.realName || player.name;
            const oldMode = player.gameMode;
            const MODE_NAMES = { 0: '生存', 1: '创造', 2: '冒险', 6: '旁观' };
            const oldModeName = MODE_NAMES[oldMode] || '未知';

            let cmdResult = d.mc.runcmd('gamemode ' + modeInfo.cmd + ' "' + playerName + '"');
            if (!cmdResult) {
                return res.status(500).json({ code: 500, msg: '修改游戏模式失败' });
            }

            d.logStore.append('admin.gamemode_update', { admin: req.user.uid, ip: d.getClientIp(req), target: playerName + '(' + xuid + ')', detail: oldModeName + '(' + oldMode + ') → ' + modeInfo.name + '(' + modeInfo.id + ')' });

            res.json({
                code: 200,
                msg: '游戏模式修改成功',
                data: { name: playerName, xuid: xuid, oldMode: oldMode, oldModeName: oldModeName, newMode: modeInfo.id, newModeName: modeInfo.name }
            });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改游戏模式失败: ' + e.message});
        }
    });

    // 重新分配玩家UID，5位数字，支持前导零
    router.put('/players/:xuid/uid', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let xuid = String(req.params.xuid || '');
            let uidStr = String(req.body.uid || '').trim();
            if (!/^\d{5}$/.test(uidStr)) {
                return res.status(400).json({ code: 400, msg: 'UID 必须为5位数字' });
            }
            let newUid = parseInt(uidStr, 10);
            if (newUid < 1 || newUid > 99999) {
                return res.status(400).json({ code: 400, msg: 'UID 范围 00001~99999' });
            }
            let pData = d.getPlayerData();
            let target = pData && pData.players ? pData.players[xuid] : null;
            if (!target) {
                return res.status(404).json({ code: 404, msg: '玩家不存在' });
            }
            // 冲突检查
            let holder = d.database.getPlayerDataByUidSQL(newUid);
            if (holder && holder.xuid !== xuid) {
                return res.status(400).json({ code: 400, msg: 'UID ' + uidStr + ' 已被玩家 ' + holder.name + ' 占用' });
            }
            let oldUid = target.uid;
            d.database.updatePlayerUidSQL(xuid, uidStr);
            target.uid = newUid;
            if (typeof pData.nextUid === 'number' && newUid >= pData.nextUid) {
                pData.nextUid = newUid + 1;
            }
            d.logStore.append('admin.uid_reassign', { admin: req.user.uid, ip: d.getClientIp(req), target: target.name + '(' + xuid + ')', detail: '旧UID ' + String(oldUid).padStart(5, '0') + ' → 新UID ' + uidStr });
            res.json({ code: 200, msg: 'UID 已更新为 ' + uidStr, data: { xuid: xuid, uid: newUid, name: target.name } });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '更新UID失败: ' + e.message});
        }
    });

    // 获取服务器系统统计信息
    router.get('/system/stats', d.adminAuth, async function(req, res) {
        try {
            await d.monitoring.refreshStats();
            let stats = d.monitoring.getSystemStats();
            res.json({ code: 200, data: stats });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取系统信息失败: ' + e.message});
        }
    });

    // 获取服务器货币名称
    router.get('/currency-name', d.adminAuth, function(req, res) {
        res.json({ code: 200, data: { name: d.getCurrencyName() } });
    });

    // 根据物品ID查询物品名称和贴图路径
    router.get('/item-info', d.adminAuth, function(req, res) {
        let itemId = (req.query.id || '').trim();
        if (!itemId) return res.status(400).json({ code: 400, msg: '缺少id参数' });
        const shortId = itemId.replace(/^minecraft:/, '');
        let name = d.getItemName(shortId);
        let image = d.getItemTexture(shortId);
        res.json({ code: 200, data: { id: itemId, name: name, image: image } });
    });

    // 获取服务器TPS
    router.get('/tps', d.adminAuth, function(req, res) {
        try {
            let data = d.monitoring.getTps();
            res.json({ code: 200, data: data });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取TPS失败: ' + e.message});
        }
    });

    // 获取全服玩家总余额统计
    router.get('/allmoney', d.adminAuth, function(req, res) {
        try {
            let data = d.monitoring.getAllMoney();
            res.json({ code: 200, data: data });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取全服余额失败: ' + e.message});
        }
    });

    // 获取经济排行数据
    router.get('/economy/rank', d.adminAuth, function(req, res) {
        try {
            let data = d.monitoring.getEconomyRank();
            res.json({ code: 200, data: data });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取经济排行失败: ' + e.message});
        }
    });
    // 获取单个玩家背包
    router.get('/players/:xuid/inventory', d.adminAuth, function(req, res) {
        try {
            let xuid = req.params.xuid;
            const itemsMap = d.getItemsMap();

            // 尝试实时查询在线玩家
            let onlinePlayer = null;
            try { onlinePlayer = d.mc.getPlayer(xuid); } catch (e) {}

            if (onlinePlayer) {
                const inventory = [];
                const armor = [];
                const offhand = [];

                try {
                    const inv = onlinePlayer.getInventory();
                    const allItems = inv.getAllItems();
                    for (let s = 0; s < allItems.length; s++) {
                        const it = allItems[s];
                        if (it.type && it.type !== '' && it.type !== 'minecraft:air') {
                            const shortId = it.type.replace(/^minecraft:/, '');
                            const info = itemsMap[shortId];
                            inventory.push({
                                slot: s, type: it.type, count: it.count,
                                name: (info && info.name) ? info.name : (it.name || shortId),
                                image: (info && info.texture) ? info.texture : ''
                            });
                        }
                    }
                } catch (e) {}

                try {
                    const armorContainer = onlinePlayer.getArmor();
                    if (armorContainer) {
                        const armorSlots = ['helmet', 'chestplate', 'leggings', 'boots'];
                        const armorItems = armorContainer.getAllItems();
                        for (let s = 0; s < armorItems.length; s++) {
                            const it = armorItems[s];
                            if (it.type && it.type !== '' && it.type !== 'minecraft:air') {
                                const shortId = it.type.replace(/^minecraft:/, '');
                                const info = itemsMap[shortId];
                                armor.push({
                                    slot: armorSlots[s] || s, type: it.type, count: it.count,
                                    name: (info && info.name) ? info.name : (it.name || shortId),
                                    image: (info && info.texture) ? info.texture : ''
                                });
                            }
                        }
                    }
                } catch (e) {}

                // 副手物品
                try {
                    const offhandItem = onlinePlayer.getOffHand();
                    if (offhandItem && offhandItem.type && offhandItem.type !== '' && offhandItem.type !== 'minecraft:air') {
                        const shortId = offhandItem.type.replace(/^minecraft:/, '');
                        const info = itemsMap[shortId];
                        offhand.push({
                            slot: 0, type: offhandItem.type, count: offhandItem.count,
                            name: (info && info.name) ? info.name : (offhandItem.name || shortId),
                            image: (info && info.texture) ? info.texture : ''
                        });
                    }
                } catch (e) {}

                return res.json({
                    code: 200,
                    data: { xuid: xuid, online: true, inventory: inventory, armor: armor, offhand: offhand }
                });
            }

            // 离线玩家：从数据库读取缓存并补全物品信息
            const cached = d.database.getPlayerInventorySQL(xuid);
            if (!cached) {
                return res.status(404).json({ code: 404, msg: '无背包缓存数据' });
            }
            res.json({
                code: 200,
                data: {
                    xuid: xuid, online: false,
                    inventory: enrichItems(cached.items, itemsMap),
                    armor: enrichItems(cached.armor || [], itemsMap),
                    offhand: enrichItems(cached.offhand || [], itemsMap),
                    saveTime: cached.saveTime
                }
            });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取背包数据失败: ' + e.message});
        }
    });

    // 修改玩家背包指定槽位（在线实时修改，离线写入快照待进服应用）
    router.put('/players/:xuid/inventory/slot', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            const xuid = String(req.params.xuid || '');
            const body = req.body || {};
            const container = String(body.container || 'items');
            if (['items', 'armor', 'offhand'].indexOf(container) === -1) {
                return res.status(400).json({ code: 400, msg: '无效的背包类型' });
            }
            const action = String(body.action || '');
            if (action !== 'clear' && action !== 'set') {
                return res.status(400).json({ code: 400, msg: '无效的操作' });
            }
            let count = Math.floor(Number(body.count));
            if (!isFinite(count)) count = 1;
            if (count < 1 || count > 64) {
                return res.status(400).json({ code: 400, msg: '物品数量需在 1-64 之间' });
            }
            let type = String(body.type || '').trim();
            if (action === 'set') {
                if (!type) return res.status(400).json({ code: 400, msg: '缺少物品ID' });
                const itemsMap = d.getItemsMap();
                const shortId = type.replace(/^minecraft:/, '');
                if (!itemsMap || !itemsMap[shortId]) {
                    return res.status(400).json({ code: 400, msg: '物品ID不存在' });
                }
                type = 'minecraft:' + shortId;
            }
            const armorSlots = ['helmet', 'chestplate', 'leggings', 'boots'];
            let slot = body.slot;
            if (container === 'items') {
                slot = parseInt(slot);
                if (isNaN(slot) || slot < 0 || slot > 35) {
                    return res.status(400).json({ code: 400, msg: '无效的槽位' });
                }
            } else if (container === 'armor') {
                slot = String(slot);
                if (armorSlots.indexOf(slot) === -1) {
                    return res.status(400).json({ code: 400, msg: '无效的装备槽位' });
                }
            } else {
                slot = 0;
            }

            const onlinePlayer = d.mc.getPlayer(xuid);
            const playerData = d.getPlayerData();
            const targetName = (playerData && playerData.players && playerData.players[xuid] && playerData.players[xuid].name) || xuid;

            if (onlinePlayer) {
                const item = action === 'set' ? d.mc.newItem(type, count) : d.mc.newItem('minecraft:air', 1);
                if (!item) return res.status(500).json({ code: 500, msg: '物品创建失败' });
                if (container === 'items') {
                    const inv = onlinePlayer.getInventory();
                    if (!inv) return res.status(500).json({ code: 500, msg: '无法读取玩家背包' });
                    inv.setItem(slot, item);
                } else if (container === 'armor') {
                    const armor = onlinePlayer.getArmor();
                    if (!armor) return res.status(500).json({ code: 500, msg: '无法读取玩家装备栏' });
                    armor.setItem(armorSlots.indexOf(slot), item);
                } else {
                    if (typeof onlinePlayer.setOffHand !== 'function') {
                        return res.status(400).json({ code: 400, msg: '当前环境不支持修改副手' });
                    }
                    onlinePlayer.setOffHand(item);
                }
                try { onlinePlayer.refreshItems(); } catch (e) {}
                try {
                    const inv = onlinePlayer.getInventory();
                    const allItems = inv ? inv.getAllItems() : [];
                    const snapshot = [];
                    for (let s = 0; s < allItems.length; s++) {
                        const it = allItems[s];
                        if (it.type && it.type !== '' && it.type !== 'minecraft:air') {
                            snapshot.push({ slot: s, type: it.type, count: it.count, name: it.name || '' });
                        }
                    }
                    const armorSnapshot = [];
                    try {
                        const armorItems = onlinePlayer.getArmor() ? onlinePlayer.getArmor().getAllItems() : [];
                        for (let s = 0; s < armorItems.length; s++) {
                            const it = armorItems[s];
                            if (it.type && it.type !== '' && it.type !== 'minecraft:air') {
                                armorSnapshot.push({ slot: armorSlots[s] || s, type: it.type, count: it.count, name: it.name || '' });
                            }
                        }
                    } catch (e) {}
                    const offhandSnapshot = [];
                    try {
                        const off = onlinePlayer.getOffHand();
                        if (off && off.type && off.type !== '' && off.type !== 'minecraft:air') {
                            offhandSnapshot.push({ slot: 0, type: off.type, count: off.count, name: off.name || '' });
                        }
                    } catch (e) {}
                    d.database.savePlayerInventorySQL(xuid, snapshot, armorSnapshot, offhandSnapshot, 0);
                } catch (e) {}
            } else {
                const snap = d.database.getPlayerInventorySQL(xuid);
                if (!snap) return res.status(404).json({ code: 404, msg: '无背包缓存数据' });
                let items = Array.isArray(snap.items) ? snap.items.slice() : [];
                let armor = Array.isArray(snap.armor) ? snap.armor.slice() : [];
                let offhand = Array.isArray(snap.offhand) ? snap.offhand.slice() : [];
                if (container === 'items') {
                    items = items.filter(function(it) { return Number(it.slot) !== slot; });
                    if (action === 'set') items.push({ slot: slot, type: type, count: count, name: '' });
                } else if (container === 'armor') {
                    armor = armor.filter(function(it) { return String(it.slot) !== slot; });
                    if (action === 'set') armor.push({ slot: slot, type: type, count: count, name: '' });
                } else {
                    offhand = [];
                    if (action === 'set') offhand.push({ slot: 0, type: type, count: count, name: '' });
                }
                d.database.savePlayerInventorySQL(xuid, items, armor, offhand, 1);
            }

            d.logStore.append('admin.inventory_edit', {
                admin: req.user.uid,
                ip: d.getClientIp(req),
                target: targetName + '(' + xuid + ')',
                detail: container + ' slot=' + slot + ' ' + action + (action === 'set' ? ' ' + type + ' x' + count : '') + (onlinePlayer ? ' online' : ' offline')
            });

            res.json({ code: 200, msg: '背包已更新', data: { online: !!onlinePlayer } });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改背包失败: ' + e.message });
        }
    });

    // 获取所有在线玩家背包
    router.get('/inventory/online', d.adminAuth, function(req, res) {
        try {
            let onlinePlayers = [];
            try { onlinePlayers = d.mc.getOnlinePlayers(); } catch (e) {}
            const itemsMap = d.getItemsMap();

            const result = [];
            onlinePlayers.forEach(function(p) {
                try {
                    const inventory = [];
                    const armor = [];
                    const inv = p.getInventory();
                    const allItems = inv.getAllItems();
                    for (let s = 0; s < allItems.length; s++) {
                        const it = allItems[s];
                        if (it.type && it.type !== '' && it.type !== 'minecraft:air') {
                            const shortId = it.type.replace(/^minecraft:/, '');
                            const info = itemsMap[shortId];
                            inventory.push({
                                slot: s, type: it.type, count: it.count,
                                name: (info && info.name) ? info.name : (it.name || shortId),
                                image: (info && info.texture) ? info.texture : ''
                            });
                        }
                    }
                    try {
                        const armorContainer = p.getArmor();
                        if (armorContainer) {
                            const armorSlots = ['helmet', 'chestplate', 'leggings', 'boots'];
                            const armorItems = armorContainer.getAllItems();
                            for (let s = 0; s < armorItems.length; s++) {
                                const it = armorItems[s];
                                if (it.type && it.type !== '' && it.type !== 'minecraft:air') {
                                    const shortId = it.type.replace(/^minecraft:/, '');
                                    const info = itemsMap[shortId];
                                    armor.push({
                                        slot: armorSlots[s] || s, type: it.type, count: it.count,
                                        name: (info && info.name) ? info.name : (it.name || shortId),
                                        image: (info && info.texture) ? info.texture : ''
                                    });
                                }
                            }
                        }
                    } catch (e) {}
                    const offhand = [];
                    try {
                        const offhandItem = p.getOffHand();
                        if (offhandItem && offhandItem.type && offhandItem.type !== '' && offhandItem.type !== 'minecraft:air') {
                            const shortId = offhandItem.type.replace(/^minecraft:/, '');
                            const info = itemsMap[shortId];
                            offhand.push({
                                slot: 0, type: offhandItem.type, count: offhandItem.count,
                                name: (info && info.name) ? info.name : (offhandItem.name || shortId),
                                image: (info && info.texture) ? info.texture : ''
                            });
                        }
                    } catch (e) {}
                    result.push({ xuid: p.xuid, name: p.name, inventory: inventory, armor: armor, offhand: offhand });
                } catch (e) {}
            });

            res.json({ code: 200, data: result });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取在线背包数据失败: ' + e.message});
        }
    });

    // 使指定在线玩家客户端崩溃
    router.post('/players/crash', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            const identifier = (req.body.identifier || '').trim();
            if (!identifier) return res.status(400).json({ code: 400, msg: '缺少identifier参数（玩家名或XUID）' });

            let target = null;
            try { target = d.mc.getPlayer(identifier); } catch (e) {}
            if (!target) {
                const onlinePlayers = d.mc.getOnlinePlayers();
                for (let i = 0; i < onlinePlayers.length; i++) {
                    if (onlinePlayers[i].name === identifier) { target = onlinePlayers[i]; break; }
                }
            }
            if (!target) return res.status(404).json({ code: 404, msg: '玩家不在线' });

            const success = target.crash();
            if (success) {
                d.logStore.append('admin.client_crash', { admin: req.user.uid, ip: d.getClientIp(req), target: target.name, detail: 'XUID:' + target.xuid });
                res.json({ code: 200, msg: '已执行', data: { name: target.name, xuid: target.xuid } });
            } else {
                res.status(500).json({ code: 500, msg: '执行失败' });
            }
        } catch (e) {
            res.status(500).json({ code: 500, msg: '操作失败: ' + e.message});
        }
    });

    // 获取玩家真实IP（公共接口，需要token验证）
    router.get('/player/report-ip', function(req, res) {
        try {
            let token = (req.query.token || '').trim();
            // 获取客户端真实IP
            let clientIp = req.ip || req.connection.remoteAddress || '';
            clientIp = clientIp.replace(/^::ffff:/, '');
            if (!token || !d.consumeIpToken) {
                return res.status(403).json({ code: 403 });
            }

            let xuid = d.consumeIpToken(token);
            if (!xuid) {
                debugModule.debugLogModule('ip')('IP验证token无效或已过期: ip=' + clientIp + ' token=' + token.substring(0, 8) + '***');
                return res.status(403).json({ code: 403 });
            }

            if (!clientIp) {
                return res.json({ code: 200 });
            }

            // 获取玩家数据
            let playerData = d.getPlayerData();
            if (!playerData || !playerData.players || !playerData.players[xuid]) {
                return res.status(404).json({ code: 404 });
            }

            let playerName = playerData.players[xuid].name || xuid;
            let oldIp = playerData.players[xuid].lastIp || '';

            // 更新lastIp
            playerData.players[xuid].lastIp = clientIp;
            d.database.setPlayerDataSQL(xuid, playerData.players[xuid]);

            // 控制台输出
            debugModule.debugLogModule('ip')('已获取到玩家 ' + playerName + '(' + xuid + ') 的真实IP: ' + clientIp + (oldIp ? ' (原IP: ' + oldIp + ')' : ''));

            res.json({ code: 200 });
        } catch (e) {
            res.status(500).json({ code: 500 });
        }
    });
}

module.exports = { registerRoutes };
