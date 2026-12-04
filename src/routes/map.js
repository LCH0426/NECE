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
 * NECE 网页地图路由
 * 地图状态、元数据、管理员触发渲染与设置
 */

function registerRoutes(router, d) {

    // 地图状态（所有登录用户）
    router.get('/map/config', d.auth, function(req, res) {
        try {
            res.json({ code: 200, data: d.mapModule.getStatus() });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取地图状态失败: ' + e.message });
        }
    });

    // 地图元数据（所有登录用户）
    router.get('/map/meta', d.auth, function(req, res) {
        try {
            const dim = ['overworld', 'nether', 'end'].includes(req.query.dim) ? req.query.dim : 'overworld';
            res.json({ code: 200, data: d.mapModule.getMeta(dim) });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取地图元数据失败: ' + e.message });
        }
    });

    // 地标数据（家园 / 领地 / 公传）
    router.get('/map/landmarks', d.auth, function(req, res) {
        try {
            const dim = ['overworld', 'nether', 'end'].includes(req.query.dim) ? req.query.dim : 'overworld';
            const admin = d.database.isAdmin(String(req.user.uid));
            const xuid = d.getXuidByUid(String(req.user.uid)) || String(req.user.uid);
            const data = d.mapModule.getLandmarks({
                dimension: dim,
                admin: admin,
                xuid: xuid,
                keyword: admin ? String(req.query.player || '') : ''
            });
            res.json({ code: 200, data: data });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取地标数据失败: ' + e.message });
        }
    });

    // 触发地图渲染（管理员）
    router.post('/map/render', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            const force = !!(req.body && req.body.force);
            const result = d.mapModule.render(force, 'web');
            if (!result.ok) {
                return res.status(400).json({ code: 400, msg: result.msg });
            }
            d.logStore.append('admin.map_render', {
                admin: req.user.uid,
                ip: d.getClientIp(req),
                target: '地图渲染',
                detail: force ? 'force' : 'normal'
            });
            res.json({ code: 200, msg: result.msg });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '触发地图渲染失败: ' + e.message });
        }
    });

    // 获取地图设置（管理员）
    router.get('/map/settings', d.adminAuth, function(req, res) {
        try {
            res.json({ code: 200, data: d.mapModule.getSettings() });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取地图设置失败: ' + e.message });
        }
    });

    // 更新地图设置（管理员）
    router.put('/map/settings', d.adminAuth, d.configLimiter, function(req, res) {
        try {
            const body = req.body || {};
            const settings = d.mapModule.updateSettings({
                autoRenderEnabled: body.autoRenderEnabled,
                scheduleMode: body.scheduleMode,
                intervalMinutes: body.intervalMinutes,
                fixedTimes: body.fixedTimes,
                chunkProcessors: body.chunkProcessors
            });
            d.logStore.append('admin.map_settings_update', {
                admin: req.user.uid,
                ip: d.getClientIp(req),
                target: '地图设置',
                detail: JSON.stringify(settings)
            });
            res.json({ code: 200, msg: '地图设置已保存', data: settings });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '保存地图设置失败: ' + e.message });
        }
    });
}

module.exports = { registerRoutes };
