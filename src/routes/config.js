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
 * NECE 配置路由模块
 * 祈愿配置管理API，修改后触发热重载
 */

function registerRoutes(router, d) {

    const WISH_CONFIG_PATH = d.pathModule.join(__dirname, '..', '..', 'wish_config.json');
    const MAIN_CONFIG_PATH = d.pathModule.join(__dirname, '..', '..', 'config.json');

    // 从wish_config.json读取祈愿配置
    function loadWishConfig() {
        try {
            let content = d.fs.readFileSync(WISH_CONFIG_PATH, 'utf-8');
            return JSON.parse(content);
        } catch (e) {
            return {};
        }
    }

    // 保存祈愿配置到wish_config.json，触发祈愿模块热重载
    function saveWishConfig(wishCfg) {
        try {
            d.fs.writeFileSync(WISH_CONFIG_PATH, JSON.stringify(wishCfg, null, 4), 'utf-8');
            d.triggerReload('wish');
        } catch (e) {
            throw e;
        }
    }

    // ===== 以下祈愿相关接口仅在 wish 模块存在时注册 =====
    if (d.hasWish) {

    // 获取祈愿配置
    router.get('/wish', d.adminAuth, function(req, res) {
        try {
            let config = loadWishConfig();
            res.json({ code: 200, data: config });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取祈愿配置失败: ' + e.message});
        }
    });

    // 修改卡池Banner图片URL
    router.put('/wish/banner', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let config = loadWishConfig();
            config.banner = req.body.banner || '';
            saveWishConfig(config);
            d.logStore.append('admin.wish_banner_update', { admin: req.user.uid, ip: d.getClientIp(req), target: 'Banner已更新', detail: '' });
            res.json({ code: 200, msg: '修改成功', data: { banner: config.banner } });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改卡池信息失败: ' + e.message});
        }
    });

    // 添加四星奖励物品
    router.post('/wish/fourStar', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let name = req.body.name;
            let snbt = req.body.snbt;
            if (!name || !snbt) {
                return res.status(400).json({ code: 400, msg: 'name和snbt为必填项' });
            }
            let config = loadWishConfig();
            if (!config.rewards) config.rewards = {};
            if (!config.rewards.fourStar) config.rewards.fourStar = [];
            let item = { name: name, snbt: snbt };
            config.rewards.fourStar.push(item);
            saveWishConfig(config);
            d.logStore.append('admin.wish_four_star_add', { admin: req.user.uid, ip: d.getClientIp(req), target: '名称:' + name, detail: '' });
            res.json({ code: 200, msg: '添加成功', data: item });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '添加四星奖励失败: ' + e.message});
        }
    });

    // 修改指定索引的四星奖励
    router.put('/wish/fourStar/:index', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let idx = parseInt(req.params.index);
            let config = loadWishConfig();
            let list = (config.rewards && config.rewards.fourStar) || [];
            if (isNaN(idx) || idx < 0 || idx >= list.length) {
                return res.status(404).json({ code: 404, msg: '奖励不存在' });
            }
            if (req.body.name !== undefined) list[idx].name = req.body.name;
            if (req.body.snbt !== undefined) list[idx].snbt = req.body.snbt;
            config.rewards.fourStar = list;
            saveWishConfig(config);
            d.logStore.append('admin.wish_four_star_update', { admin: req.user.uid, ip: d.getClientIp(req), target: '索引:' + idx + ' 名称:' + list[idx].name, detail: '' });
            res.json({ code: 200, msg: '修改成功', data: list[idx] });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改四星奖励失败: ' + e.message});
        }
    });

    // 删除指定索引的四星奖励
    router.delete('/wish/fourStar/:index', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let idx = parseInt(req.params.index);
            let config = loadWishConfig();
            let list = (config.rewards && config.rewards.fourStar) || [];
            if (isNaN(idx) || idx < 0 || idx >= list.length) {
                return res.status(404).json({ code: 404, msg: '奖励不存在' });
            }
            let removed = list.splice(idx, 1)[0];
            config.rewards.fourStar = list;
            saveWishConfig(config);
            d.logStore.append('admin.wish_four_star_delete', { admin: req.user.uid, ip: d.getClientIp(req), target: '名称:' + removed.name, detail: '' });
            res.json({ code: 200, msg: '删除成功' });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '删除四星奖励失败: ' + e.message});
        }
    });

    // 添加五星奖励物品
    router.post('/wish/fiveStar', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let name = req.body.name;
            let snbt = req.body.snbt;
            let description = req.body.description || '';
            if (!name || !snbt) {
                return res.status(400).json({ code: 400, msg: 'name和snbt为必填项' });
            }
            let config = loadWishConfig();
            if (!config.rewards) config.rewards = {};
            if (!config.rewards.fiveStar) config.rewards.fiveStar = [];
            let item = { name: name, snbt: snbt, description: description };
            config.rewards.fiveStar.push(item);
            saveWishConfig(config);
            d.logStore.append('admin.wish_five_star_add', { admin: req.user.uid, ip: d.getClientIp(req), target: '名称:' + name, detail: '' });
            res.json({ code: 200, msg: '添加成功', data: item });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '添加五星奖励失败: ' + e.message});
        }
    });

    // 修改指定索引的五星奖励
    router.put('/wish/fiveStar/:index', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let idx = parseInt(req.params.index);
            let config = loadWishConfig();
            let list = (config.rewards && config.rewards.fiveStar) || [];
            if (isNaN(idx) || idx < 0 || idx >= list.length) {
                return res.status(404).json({ code: 404, msg: '奖励不存在' });
            }
            if (req.body.name !== undefined) list[idx].name = req.body.name;
            if (req.body.snbt !== undefined) list[idx].snbt = req.body.snbt;
            if (req.body.description !== undefined) list[idx].description = req.body.description;
            config.rewards.fiveStar = list;
            saveWishConfig(config);
            d.logStore.append('admin.wish_five_star_update', { admin: req.user.uid, ip: d.getClientIp(req), target: '索引:' + idx + ' 名称:' + list[idx].name, detail: '' });
            res.json({ code: 200, msg: '修改成功', data: list[idx] });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改五星奖励失败: ' + e.message});
        }
    });

    // 删除指定索引的五星奖励
    router.delete('/wish/fiveStar/:index', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let idx = parseInt(req.params.index);
            let config = loadWishConfig();
            let list = (config.rewards && config.rewards.fiveStar) || [];
            if (isNaN(idx) || idx < 0 || idx >= list.length) {
                return res.status(404).json({ code: 404, msg: '奖励不存在' });
            }
            let removed = list.splice(idx, 1)[0];
            config.rewards.fiveStar = list;
            saveWishConfig(config);
            d.logStore.append('admin.wish_five_star_delete', { admin: req.user.uid, ip: d.getClientIp(req), target: '名称:' + removed.name, detail: '' });
            res.json({ code: 200, msg: '删除成功' });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '删除五星奖励失败: ' + e.message});
        }
    });

    // 添加核心兑换商店物品
    router.post('/wish/coreShop', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let name = req.body.name;
            let snbt = req.body.snbt;
            let cost = req.body.cost;
            if (!name || !snbt || cost === undefined) {
                return res.status(400).json({ code: 400, msg: 'name、snbt和cost为必填项' });
            }
            let config = loadWishConfig();
            if (!config.coreShop) config.coreShop = [];
            let item = { name: name, snbt: snbt, cost: cost, description: req.body.description || '', icon: req.body.icon || '' };
            config.coreShop.push(item);
            saveWishConfig(config);
            d.logStore.append('admin.wish_core_add', { admin: req.user.uid, ip: d.getClientIp(req), target: '名称:' + name, detail: '' });
            res.json({ code: 200, msg: '添加成功', data: item });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '添加核心兑换物品失败: ' + e.message});
        }
    });

    // 修改指定索引的核心兑换物品
    router.put('/wish/coreShop/:index', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let idx = parseInt(req.params.index);
            let config = loadWishConfig();
            let list = config.coreShop || [];
            if (isNaN(idx) || idx < 0 || idx >= list.length) {
                return res.status(404).json({ code: 404, msg: '兑换物品不存在' });
            }
            if (req.body.name !== undefined) list[idx].name = req.body.name;
            if (req.body.snbt !== undefined) list[idx].snbt = req.body.snbt;
            if (req.body.cost !== undefined) list[idx].cost = req.body.cost;
            if (req.body.description !== undefined) list[idx].description = req.body.description;
            if (req.body.icon !== undefined) list[idx].icon = req.body.icon;
            config.coreShop = list;
            saveWishConfig(config);
            d.logStore.append('admin.wish_core_update', { admin: req.user.uid, ip: d.getClientIp(req), target: '索引:' + idx + ' 名称:' + list[idx].name, detail: '' });
            res.json({ code: 200, msg: '修改成功', data: list[idx] });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改核心兑换物品失败: ' + e.message});
        }
    });

    // 删除指定索引的核心兑换物品
    router.delete('/wish/coreShop/:index', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            const idx = parseInt(req.params.index);
            let config = loadWishConfig();
            let list = config.coreShop || [];
            if (isNaN(idx) || idx < 0 || idx >= list.length) {
                return res.status(404).json({ code: 404, msg: '兑换物品不存在' });
            }
            let removed = list.splice(idx, 1)[0];
            config.coreShop = list;
            saveWishConfig(config);
            d.logStore.append('admin.wish_core_delete', { admin: req.user.uid, ip: d.getClientIp(req), target: '名称:' + removed.name, detail: '' });
            res.json({ code: 200, msg: '删除成功' });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '删除核心兑换物品失败: ' + e.message});
        }
    });

    // 修改三星物品的尘核掉落范围
    router.put('/wish/threeStar', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let cfg = loadWishConfig();
            if (!cfg.rewards) cfg.rewards = {};
            if (!cfg.rewards.threeStar) cfg.rewards.threeStar = {};
            if (req.body.minDust !== undefined) {
                const min = parseInt(req.body.minDust);
                if (isNaN(min) || min < 0) return res.status(400).json({ code: 400, msg: 'minDust必须为非负整数' });
                cfg.rewards.threeStar.minDust = min;
            }
            if (req.body.maxDust !== undefined) {
                const max = parseInt(req.body.maxDust);
                if (isNaN(max) || max < 0) return res.status(400).json({ code: 400, msg: 'maxDust必须为非负整数' });
                cfg.rewards.threeStar.maxDust = max;
            }
            if (cfg.rewards.threeStar.minDust > cfg.rewards.threeStar.maxDust) {
                return res.status(400).json({ code: 400, msg: 'minDust不能大于maxDust' });
            }
            saveWishConfig(cfg);
            d.logStore.append('admin.wish_three_star_update', { admin: req.user.uid, ip: d.getClientIp(req), target: JSON.stringify(cfg.rewards.threeStar), detail: '' });
            res.json({ code: 200, msg: '修改成功', data: cfg.rewards.threeStar });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改三星物品配置失败: ' + e.message});
        }
    });

    // 修改祈愿概率配置
    router.put('/wish/rates', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let cfg = loadWishConfig();
            if (!cfg.rates) cfg.rates = {};
            if (req.body.fiveStar !== undefined) {
                let v = parseFloat(req.body.fiveStar);
                if (isNaN(v) || v < 0 || v > 1) return res.status(400).json({ code: 400, msg: 'fiveStar概率必须在0-1之间' });
                cfg.rates.fiveStar = v;
            }
            if (req.body.fourStar !== undefined) {
                let v = parseFloat(req.body.fourStar);
                if (isNaN(v) || v < 0 || v > 1) return res.status(400).json({ code: 400, msg: 'fourStar概率必须在0-1之间' });
                cfg.rates.fourStar = v;
            }
            // 软保底：达到该抽数后概率逐步提升
            if (req.body.fiveStarSoftPity !== undefined) {
                let v = parseInt(req.body.fiveStarSoftPity);
                if (isNaN(v) || v < 1) return res.status(400).json({ code: 400, msg: 'fiveStarSoftPity必须为正整数' });
                cfg.rates.fiveStarSoftPity = v;
            }
            // 硬保底：达到该抽数必出五星
            if (req.body.fiveStarHardPity !== undefined) {
                let v = parseInt(req.body.fiveStarHardPity);
                if (isNaN(v) || v < 1) return res.status(400).json({ code: 400, msg: 'fiveStarHardPity必须为正整数' });
                cfg.rates.fiveStarHardPity = v;
            }
            if (req.body.fourStarGuarantee !== undefined) {
                let v = parseInt(req.body.fourStarGuarantee);
                if (isNaN(v) || v < 1) return res.status(400).json({ code: 400, msg: 'fourStarGuarantee必须为正整数' });
                cfg.rates.fourStarGuarantee = v;
            }
            saveWishConfig(cfg);
            d.logStore.append('admin.wish_rates_update', { admin: req.user.uid, ip: d.getClientIp(req), target: JSON.stringify(cfg.rates), detail: '' });
            res.json({ code: 200, msg: '修改成功', data: cfg.rates });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改祈愿概率配置失败: ' + e.message});
        }
    });

    // 修改祈愿花费配置
    router.put('/wish/cost', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let cfg = loadWishConfig();
            if (!cfg.cost) cfg.cost = {};
            if (req.body.single !== undefined) {
                let v = parseInt(req.body.single);
                if (isNaN(v) || v < 0) return res.status(400).json({ code: 400, msg: 'single必须为非负整数' });
                cfg.cost.single = v;
            }
            if (req.body.ten !== undefined) {
                let v = parseInt(req.body.ten);
                if (isNaN(v) || v < 0) return res.status(400).json({ code: 400, msg: 'ten必须为非负整数' });
                cfg.cost.ten = v;
            }
            saveWishConfig(cfg);
            d.logStore.append('admin.wish_cost_update', { admin: req.user.uid, ip: d.getClientIp(req), target: JSON.stringify(cfg.cost), detail: '' });
            res.json({ code: 200, msg: '修改成功', data: cfg.cost });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改祈愿花费配置失败: ' + e.message});
        }
    });

    // 修改祈愿系统说明文本
    router.put('/wish/description', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            let cfg = loadWishConfig();
            if (req.body.description !== undefined) {
                cfg.description = req.body.description;
            }
            saveWishConfig(cfg);
            d.logStore.append('admin.wish_description_update', { admin: req.user.uid, ip: d.getClientIp(req), target: 'description已更新', detail: '' });
            res.json({ code: 200, msg: '修改成功', data: { description: cfg.description } });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改祈愿系统说明失败: ' + e.message});
        }
    });

    } // end hasWish

    // ===== 连锁挖矿套餐配置 =====
    const CHAIN_PLAN_KEYS = ['free', 'lite', 'standard', 'pro', 'max', 'ultra'];

    // 获取套餐配置
    router.get('/chain-plans', d.adminAuth, function(req, res) {
        try {
            const plans = (d.chainPlans && d.chainPlans.get()) || {};
            res.json({ code: 200, data: plans });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取套餐配置失败: ' + e.message });
        }
    });

    // 更新套餐配置（仅价格与额度，固定六档套餐）
    router.put('/chain-plans', d.adminAuth, d.configLimiter, function(req, res) {
        try {
            const body = req.body || {};
            const current = (d.chainPlans && d.chainPlans.get()) || {};
            const next = {};
            for (let i = 0; i < CHAIN_PLAN_KEYS.length; i++) {
                const key = CHAIN_PLAN_KEYS[i];
                const src = Object.assign({}, current[key] || {});
                const input = body[key] || {};
                if (input.price !== undefined) {
                    const price = Number(input.price);
                    if (!isFinite(price) || price < 0 || !Number.isInteger(price)) {
                        return res.status(400).json({ code: 400, msg: key + ' 的价格必须为非负整数' });
                    }
                    src.price = price;
                }
                if (input.dailyLimit !== undefined) {
                    if (key === 'ultra') {
                        src.dailyLimit = 0;
                    } else {
                        const limit = Number(input.dailyLimit);
                        if (!isFinite(limit) || limit < 0 || !Number.isInteger(limit)) {
                            return res.status(400).json({ code: 400, msg: key + ' 的额度必须为非负整数' });
                        }
                        src.dailyLimit = limit;
                    }
                }
                if (src.duration === undefined) {
                    src.duration = (key === 'free' || key === 'ultra') ? 0 : 7;
                } else {
                    src.duration = key === 'ultra' ? 0 : (Number(src.duration) || 0);
                }
                next[key] = src;
            }
            if (d.chainPlans && d.chainPlans.save) d.chainPlans.save(next);
            d.logStore.append('admin.chain_plans_update', {
                admin: req.user.uid,
                ip: d.getClientIp(req),
                target: '套餐配置',
                detail: JSON.stringify(next)
            });
            res.json({ code: 200, msg: '套餐配置已保存', data: next });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '保存套餐配置失败: ' + e.message });
        }
    });

    // ===== 称号商店 =====
    const TITLE_SHOP_LIMIT = 100;

    function normalizeTitleName(name) {
        return String(name || '').replace(/§[0-9a-fk-or]/gi, '').toLowerCase();
    }

    function validateTitleItem(name, cost) {
        const title = String(name || '').trim();
        if (!title || title.length > 20) return { error: '称号名称需为 1-20 个字符' };
        const plain = normalizeTitleName(title);
        if (!plain) return { error: '称号名称不能只包含颜色代码' };
        const price = Math.floor(Number(cost));
        if (!isFinite(price) || price < 0) return { error: '价格必须为非负整数' };
        return { name: title, cost: price, plain: plain };
    }

    function getTitleShopItems() {
        const items = (d.titleShop && d.titleShop.get()) || [];
        return Array.isArray(items) ? items : [];
    }

    // 获取称号商店列表
    router.get('/title-shop', d.adminAuth, function(req, res) {
        try {
            res.json({ code: 200, data: getTitleShopItems() });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '获取称号商店失败: ' + e.message });
        }
    });

    // 新增称号
    router.post('/title-shop', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            const items = getTitleShopItems();
            if (items.length >= TITLE_SHOP_LIMIT) {
                return res.status(400).json({ code: 400, msg: '称号数量已达上限 ' + TITLE_SHOP_LIMIT });
            }
            const v = validateTitleItem(req.body.name, req.body.cost);
            if (v.error) return res.status(400).json({ code: 400, msg: v.error });
            if (items.some(it => normalizeTitleName(it.name) === v.plain)) {
                return res.status(400).json({ code: 400, msg: '该称号已存在' });
            }
            items.push({ name: v.name, cost: v.cost });
            if (d.titleShop && d.titleShop.save) d.titleShop.save(items);
            d.logStore.append('admin.title_shop_add', {
                admin: req.user.uid,
                ip: d.getClientIp(req),
                target: v.name,
                detail: '价格=' + v.cost
            });
            res.json({ code: 200, msg: '添加成功', data: items });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '添加称号失败: ' + e.message });
        }
    });

    // 修改称号名称或价格
    router.put('/title-shop/:index', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            const idx = parseInt(req.params.index);
            const items = getTitleShopItems();
            if (isNaN(idx) || idx < 0 || idx >= items.length) {
                return res.status(404).json({ code: 404, msg: '称号不存在' });
            }
            const name = req.body.name !== undefined ? req.body.name : items[idx].name;
            const cost = req.body.cost !== undefined ? req.body.cost : items[idx].cost;
            const v = validateTitleItem(name, cost);
            if (v.error) return res.status(400).json({ code: 400, msg: v.error });
            if (items.some((it, i) => i !== idx && normalizeTitleName(it.name) === v.plain)) {
                return res.status(400).json({ code: 400, msg: '该称号已存在' });
            }
            items[idx] = { name: v.name, cost: v.cost };
            if (d.titleShop && d.titleShop.save) d.titleShop.save(items);
            d.logStore.append('admin.title_shop_update', {
                admin: req.user.uid,
                ip: d.getClientIp(req),
                target: v.name,
                detail: '价格=' + v.cost
            });
            res.json({ code: 200, msg: '修改成功', data: items });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '修改称号失败: ' + e.message });
        }
    });

    // 删除称号
    router.delete('/title-shop/:index', d.adminAuth, d.writeLimiter, function(req, res) {
        try {
            const idx = parseInt(req.params.index);
            const items = getTitleShopItems();
            if (isNaN(idx) || idx < 0 || idx >= items.length) {
                return res.status(404).json({ code: 404, msg: '称号不存在' });
            }
            const removed = items.splice(idx, 1)[0];
            if (d.titleShop && d.titleShop.save) d.titleShop.save(items);
            d.logStore.append('admin.title_shop_delete', {
                admin: req.user.uid,
                ip: d.getClientIp(req),
                target: removed && removed.name ? removed.name : '',
                detail: ''
            });
            res.json({ code: 200, msg: '删除成功', data: items });
        } catch (e) {
            res.status(500).json({ code: 500, msg: '删除称号失败: ' + e.message });
        }
    });
}

module.exports = { registerRoutes };
