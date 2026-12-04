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
 * NECE 公告管理路由
 * 公告的新增、删除、列表与已读名单查询
 */

function registerRoutes(router, d) {

    // 获取公告列表（含已读人数）
    router.get('/notices', d.adminAuth, function(req, res) {
        try {
            const list = d.database.getNotices(200);
            res.json({ code: 200, data: list });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取公告列表失败: ' + e.message });
        }
    });

    // 发布公告
    router.post('/notices', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            const content = String(req.body.content || '').trim();
            if (!content) {
                return res.status(400).json({ code: 400, msg: '公告内容不能为空' });
            }
            if (content.length > 2000) {
                return res.status(400).json({ code: 400, msg: '公告内容不能超过2000字符' });
            }
            const author = String(req.body.author || '').trim() || '系统';
            if (author.length > 20) {
                return res.status(400).json({ code: 400, msg: '署名不能超过20字符' });
            }
            const id = d.database.addNotice(content, String(req.user.uid), author);
            if (!id) {
                return res.status(500).json({ code: 500, msg: '公告写入失败，请确认 Web 服务已初始化' });
            }
            d.logStore.append('admin.notice_add', {
                admin: req.user.uid,
                ip: d.getClientIp(req),
                target: '公告ID:' + id,
                detail: author + ' | ' + content.substring(0, 100)
            });
            try {
                const notice = d.database.getNoticeById(id);
                if (notice && d.noticeModule) d.noticeModule.notifyPublish(notice);
            } catch (e) {
                logger.warn('[Web] 公告在线通知失败: ' + e.message);
            }
            res.json({ code: 200, msg: '公告已发布', data: { id: id } });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '发布公告失败: ' + e.message });
        }
    });

    // 删除公告
    router.delete('/notices/:id', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            const id = parseInt(req.params.id);
            if (isNaN(id)) {
                return res.status(400).json({ code: 400, msg: '无效的公告ID' });
            }
            const notice = d.database.getNoticeById(id);
            if (!notice) {
                return res.status(404).json({ code: 404, msg: '公告不存在' });
            }
            d.database.deleteNotice(id);
            d.logStore.append('admin.notice_delete', {
                admin: req.user.uid,
                ip: d.getClientIp(req),
                target: '公告ID:' + id,
                detail: String(notice.content || '').substring(0, 100)
            });
            res.json({ code: 200, msg: '公告已删除' });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '删除公告失败: ' + e.message });
        }
    });

    // 获取公告已读名单
    router.get('/notices/:id/reads', d.adminAuth, function(req, res) {
        try {
            const id = parseInt(req.params.id);
            if (isNaN(id)) {
                return res.status(400).json({ code: 400, msg: '无效的公告ID' });
            }
            const notice = d.database.getNoticeById(id);
            if (!notice) {
                return res.status(404).json({ code: 404, msg: '公告不存在' });
            }
            const reads = d.database.getNoticeReads(id);
            res.json({ code: 200, data: { notice: notice, reads: reads } });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取已读名单失败: ' + e.message });
        }
    });
}

module.exports = { registerRoutes };
