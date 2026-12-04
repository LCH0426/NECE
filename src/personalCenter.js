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
 * NECE 个人中心模块
 * 个人设置、冒险等级、数据统计、UID搜索
 */

const U = require('./utils');
const D = require('./debug');

/** 设置界面表单描述（动态生成以支持 i18n） */
function getPlayerSettingsSchema(lang) {
    return [
        { type: 'label', text: '§b' + t(lang, 'pc.welcome') },
        { key: 'enableWelcome', label: '§e' + t(lang, 'pc.enable_welcome') },
        { key: 'enableActionbar', label: '§e' + t(lang, 'pc.enable_actionbar') },
        { key: 'enableActionbarShowPing', label: '§e' + t(lang, 'pc.actionbar_ping') },
        { key: 'enableIpDetector', label: '§e' + t(lang, 'pc.enable_ip_detector') },
        { key: 'enableIpVerify', label: '§e' + t(lang, 'pc.enable_ip_verify') },
        { type: 'label', text: '§b' + t(lang, 'pc.sidebar_title') },
        { key: 'enableActionbarMoney', label: '§e' + t(lang, 'pc.sidebar_money') },
        { key: 'enableActionbarPing', label: '§e' + t(lang, 'pc.sidebar_ping') },
        { key: 'enableActionbarTps', label: '§e' + t(lang, 'pc.sidebar_tps') },
        { key: 'enableActionbarSpeed', label: '§e' + t(lang, 'pc.sidebar_speed') },
        { key: 'enableActionbarBiome', label: '§e' + t(lang, 'pc.sidebar_biome') },
        { key: 'enableActionbarTime', label: '§e' + t(lang, 'pc.sidebar_time') },
        { type: 'label', text: '§b' + t(lang, 'pc.join_items') },
        { key: 'enableGiveClock', label: '§e' + t(lang, 'pc.give_clock') },
        { key: 'enableGiveCompass', label: '§e' + t(lang, 'pc.give_compass') },
        { type: 'label', text: '§b' + t(lang, 'pc.misc') },
        { key: 'enableBankNotice', label: '§e' + t(lang, 'pc.bank_notice') },
        { key: 'enableDeathTeleportPopup', label: '§e' + t(lang, 'pc.death_tp_popup') },
        { type: 'label', text: '§b' + t(lang, 'pc.friend_settings') },
        { key: 'allowFriendRequests', label: '§e' + t(lang, 'pc.allow_friend') },
        { key: 'acceptStrangerMessages', label: '§e' + t(lang, 'pc.accept_stranger') },
        { key: 'enableMessageNotification', label: '§e' + t(lang, 'pc.new_msg_notify') },
        { key: 'enableFriendRequestNotification', label: '§e' + t(lang, 'pc.friend_req_notify') },
        { key: 'enableMailNotification', label: '§e' + t(lang, 'pc.mail_notify') },
        { type: 'label', text: '§b' + t(lang, 'pc.tp_settings') },
        { key: 'enableTpaRejectMode', label: '§c' + t(lang, 'pc.reject_tpa') },
        { type: 'label', text: '§b' + t(lang, 'pc.debug_settings') },
        { key: 'enableDebug', label: '§e' + t(lang, 'pc.enable_debug') },
        { type: 'label', text: '§b' + t(lang, 'pc.lang_settings') },
        { type: 'dropdown', key: 'locale', label: '§e' + t(lang, 'pc.lang_label'), options: ['zh_CN'], optionLabels: ['简体中文'] }
    ];
}

let _deps = {};

function getLocale(xuid) {
    if (_deps.getPlayerSetting && xuid) {
        var locale = _deps.getPlayerSetting(xuid, 'locale');
        D.debugLogModule('personalCenter')('getLocale: xuid=' + xuid + ', locale=' + locale + ', result=' + (locale || getSystemLang()));
        return locale || getSystemLang();
    }
    return getSystemLang();
}

function getSystemLang() {
    return _deps.getSystemLanguage ? _deps.getSystemLanguage() : 'zh_CN';
}

function t(lang) {
    if (!_deps.t) return lang;
    var args = [];
    for (var i = 0; i < arguments.length; i++) args.push(arguments[i]);
    return _deps.t.apply(null, args);
}

// 冒险等级升级经验表，由 index.js 通过 setLevelUpExp 注入
// _levelUpExp[i] 表示达到第 i+1 级所需的累计经验
let _levelUpExp = [];

/**
 * 初始化个人中心模块
 * @param {object} deps - 依赖对象（money, getPlayerData, friendModule, mailModule 等）
 */
function init(deps) {
	_deps = deps;
}

/**
 * 设置冒险等级升级经验表
 * @param {number[]} table - 经验阈值数组，table[i] 为达到第 i+1 级的累计经验
 */
function setLevelUpExp(table) {
	_levelUpExp = table;
}

// ============ 等级/统计工具函数 ============

/**
 * 获取或初始化玩家的统计计数块（挖掘/放置/击杀/死亡/游玩时长/生物击杀）
 * @param {string} xuid - 玩家XUID
 * @returns {object|null} 统计数据对象，玩家不存在时返回null
 */
function obtainStatBlock(xuid) {
	let pd = _deps.getPlayerData();
	let p = pd.players[xuid];
	if (!p) return null;
	if (!p.count) {
		p.count = { mining: 0, placing: 0, kills: 0, deaths: 0, playTime: 0, mobKills: 0 };
		if (_deps.markPlayerDirty) _deps.markPlayerDirty(xuid);
	}
	if (p.count.mobKills === undefined) p.count.mobKills = 0;
	return p.count;
}

/**
 * 对玩家的指定统计字段增加数值
 * @param {string} xuid - 玩家XUID
 * @param {string} field - 统计字段名（mining/placing/kills/deaths/playTime/mobKills）
 * @param {number} amount - 增加的数量
 */
function bumpStat(xuid, field, amount) {
	const blk = obtainStatBlock(xuid);
	if (!blk) return;
	blk[field] = (blk[field] || 0) + amount;
	if (_deps.markPlayerDirty) _deps.markPlayerDirty(xuid);
}

/**
 * 获取玩家的累计经验（以 playTime 字段作为经验值来源）
 * @param {string} xuid - 玩家XUID
 * @returns {number} 累计经验（取整）
 */
function getPlayerExpByXuid(xuid) {
	let pd = _deps.getPlayerData();
	let p = pd.players[xuid];
	if (p && p.count && p.count.playTime !== undefined) {
		return Math.floor(p.count.playTime);
	}
	return 0;
}

/**
 * 根据累计经验通过二分查找计算冒险等级
 * @param {number} exp - 累计经验值
 * @returns {{ level: number, currentExp: number, nextExp: number, totalExp: number }}
 *   level: 当前等级（1-based）, currentExp: 当前级已获经验, nextExp: 升级所需经验, totalExp: 累计总经验
 */
function calculateAdventureLevel(exp) {
	exp = Math.max(0, exp);
	const maxLevel = _levelUpExp.length;
	// 经验表未初始化时返回默认等级1
	if (maxLevel === 0) {
		return { level: 1, currentExp: exp, nextExp: 0, totalExp: exp };
	}
	// 二分查找：找到 exp >= _levelUpExp[mid] 的最大 mid
	let lo = 0, hi = maxLevel - 1;
	while (lo < hi) {
		const mid = Math.ceil((lo + hi) / 2);
		if (exp >= _levelUpExp[mid]) {
			lo = mid;
		} else {
			hi = mid - 1;
		}
	}
	const level = lo + 1;
	let currentExp = exp - _levelUpExp[lo];
	let nextExp = lo + 1 < maxLevel ? _levelUpExp[lo + 1] - _levelUpExp[lo] : 0;
	if (level >= maxLevel) {
		// 已满级
		nextExp = 0;
		currentExp = exp - _levelUpExp[maxLevel - 1];
	}
	return {
		level: level,
		currentExp: currentExp,
		nextExp: nextExp,
		totalExp: exp
	};
}

/**
 * 获取指定等级所需的累计经验
 * @param {number} targetLevel - 目标等级（1-based）
 * @returns {number} 该等级的累计经验阈值
 */
function getTotalExpByLevel(targetLevel) {
	targetLevel = Math.max(1, Math.min(targetLevel, _levelUpExp.length));
	return _levelUpExp[targetLevel - 1] || 0;
}

/**
 * 获取玩家已领取的等级奖励范围
 * @param {string} xuid - 玩家XUID
 * @returns {{ min: number, max: number }} 已领取的等级范围，rw字段格式为 "min-max"
 */
function getPlayerRewardRange(xuid) {
	let pd = _deps.getPlayerData();
	let p = pd.players[xuid];
	if (!p || !p.rw) return { min: 1, max: 0 };
	const parts = p.rw.split("-");
	return {
		min: parseInt(parts[0]) || 1,
		max: parseInt(parts[1]) || 0
	};
}

/**
 * 更新玩家的等级奖励领取记录（扩展上限），并立即持久化
 * @param {string} xuid - 玩家XUID
 * @param {number} newMaxLevel - 新的最大已领取等级
 * @returns {boolean} 是否有更新（新等级大于旧上限时才更新）
 */
function updatePlayerRewardRecord(xuid, newMaxLevel) {
	let pd = _deps.getPlayerData();
	let p = pd.players[xuid];
	if (!p) return false;
	const oldRange = getPlayerRewardRange(xuid);
	if (newMaxLevel <= oldRange.max) return false;
	p.rw = "1-" + newMaxLevel;
	if (_deps.markPlayerDirty) _deps.markPlayerDirty(xuid);
	_deps.savePlayerDataNow();  // 奖励记录变更立即写盘，防止崩溃丢失
	return true;
}

/**
 * 领取等级奖励，将经验转换为货币添加到玩家账户
 * @param {Player} player - 玩家
 * @param {number} rewardExp - 奖励经验值（即货币数量）
 * @returns {boolean} 是否领取成功
 */
function claimLevelReward(player, rewardExp) {
	const lang = getLocale(player.xuid);
	if (rewardExp <= 0) return false;
	try {
		if (_deps.addPlayerMoney(player, rewardExp, t(lang, 'pc.reason_claim'))) {
			return true;
		}
		return false;
	} catch (error) {
		logger.error(t(lang, 'pc.log_claim_failed') + player.name + t(lang, 'pc.log_claim_failed2') + error.message);
		return false;
	}
}

/**
 * 通过UID在玩家数据中查找并返回完整玩家信息（含冒险等级）
 * @param {number} targetUid - 目标UID
 * @returns {object|null} 玩家信息对象，未找到返回null
 */
function findPlayerByUid(targetUid) {
	let pd = _deps.getPlayerData();
	for (let xuid in pd.players) {
		const player = pd.players[xuid];
		if (player && player.uid === targetUid) {
			let exp = getPlayerExpByXuid(xuid);
			let levelInfo = calculateAdventureLevel(exp);
			return {
				name: player.name,
				uid: player.uid,
				registerTime: player.registerTime,
				rw: player.rw,
				count: player.count,
				xuid: xuid,
				adventureLevel: levelInfo.level,
				adventureExp: levelInfo.currentExp + '/' + (levelInfo.nextExp || t(getSystemLang(), 'pc.max_level_reward')),
				totalExp: levelInfo.totalExp
			};
		}
	}
	return null;
}

/**
 * 获取所有有效玩家并按UID升序排列（用于UID列表分页展示）
 * @returns {Array} 排序后的玩家数组
 */
function getAllPlayersSorted() {
	let pd = _deps.getPlayerData();
	return Object.values(pd.players)
		.filter(function(player) { return player && player.uid !== undefined; })
		.sort(function(a, b) { return a.uid - b.uid; });
}

// ============ Player 原型扩展 ============

/**
 * 在 LLSE_Player 原型上定义 uid 和 adventureLevelInfo 只读属性
 * uid: 从玩家数据中读取，未注册时返回 "未注册"
 * adventureLevelInfo: 动态计算冒险等级信息
 */
function installPrototypeExtensions() {
	Object.defineProperty(LLSE_Player.prototype, "uid", {
		get: function() {
			let pd = _deps.getPlayerData();
			if (!pd || !pd.players) return t(getSystemLang(), 'pc.unregistered');
			const p = pd.players[this.xuid];
			return p && p.uid !== undefined ? p.uid : t(getSystemLang(), 'pc.unregistered');
		},
		set: function() {
			logger.error(t(getSystemLang(), 'pc.forbidden_uid') + this.name + t(getSystemLang(), 'pc.forbidden_uid2') + this.xuid + t(getSystemLang(), 'pc.forbidden_uid3'));
			return false;
		},
		enumerable: true
	});

	Object.defineProperty(LLSE_Player.prototype, "adventureLevelInfo", {
		get: function() {
			const exp = getPlayerExpByXuid(this.xuid);
			return calculateAdventureLevel(exp);
		},
		enumerable: true
	});
}

// ============ 冒险等级 UI ============

/**
 * 显示冒险等级详情面板（弹窗形式），展示等级、经验、升级进度
 * @param {Player} player - 玩家
 */
function showAdventureLevelDetail(player) {
	const lang = getLocale(player.xuid);
	let levelInfo = player.adventureLevelInfo;
	let content = '';
	content += '§a' + t(lang, 'pc.player_name') + '§f' + player.name + '\n';
	content += '§a' + t(lang, 'pc.uid_label') + '§f' + player.uid + '\n';
	content += '§a' + t(lang, 'pc.adventure_level') + '§f' + levelInfo.level + t(lang, 'pc.level_suffix') + '\n';
	content += '§a' + t(lang, 'pc.cumulative_exp') + '§f' + levelInfo.totalExp + t(lang, 'pc.points_suffix') + '\n';
	if (levelInfo.nextExp > 0) {
		content += '§a' + t(lang, 'pc.progress_label') + '§f' + levelInfo.currentExp + '/' + levelInfo.nextExp + '\n';
		content += '§a' + t(lang, 'pc.exp_to_upgrade') + '§f' + (levelInfo.nextExp - levelInfo.currentExp) + ' ' + t(lang, 'pc.exp_points_suffix') + '\n';
	} else {
		content += '§a' + t(lang, 'pc.current_level_progress') + '§f' + t(lang, 'pc.max_level_reached') + levelInfo.currentExp + t(lang, 'pc.exp_suffix2') + '\n';
		content += '§a' + t(lang, 'pc.tip_max') + '§f' + t(lang, 'pc.tip_max_level') + '\n';
	}
	content += '-------------------------\n';

	player.sendModalForm(
		'§a' + t(lang, 'pc.detail_title'),
		content,
		t(lang, 'pc.back_panel'),
		t(lang, 'pc.close'),
		function(p, res) {
			if (res === true) showAdventureLevelPanel(p);
		}
	);
}

/**
 * 显示冒险等级主面板，包含等级概览和功能按钮（详情/奖励/返回）
 * @param {Player} player - 玩家
 */
function showAdventureLevelPanel(player) {
	const lang = getLocale(player.xuid);
	let levelInfo = player.adventureLevelInfo;
	const levelPanel = mc.newSimpleForm();
	levelPanel.setTitle('§a' + t(lang, 'pc.level_panel'));

	let content = '-------------------------\n';
	content += '§a' + t(lang, 'pc.current_level') + '§f' + levelInfo.level + t(lang, 'pc.level_suffix') + '\n';
	content += '§a' + t(lang, 'pc.total_exp') + '§f' + levelInfo.totalExp + '\n';
	if (levelInfo.nextExp > 0) {
		content += '§a' + t(lang, 'pc.current_progress') + '§f' + levelInfo.currentExp + '/' + levelInfo.nextExp + '\n';
		content += '§a' + t(lang, 'pc.exp_needed') + '§f' + (levelInfo.nextExp - levelInfo.currentExp) + t(lang, 'pc.exp_suffix') + '\n';
	} else {
		content += '§a' + t(lang, 'pc.current_progress') + '§f' + levelInfo.currentExp + '/' + t(lang, 'pc.max_level') + '\n';
		content += t(lang, 'pc.status_label') + t(lang, 'pc.max_level_status') + '\n';
	}
	content += '-------------------------\n';
	content += '§a' + t(lang, 'pc.select_function');

	levelPanel.setContent(content);
	levelPanel.addButton(t(lang, 'pc.level_detail'), 'textures/ui/sidebar_icons/dressing_room_capes.png');
	levelPanel.addButton(t(lang, 'pc.level_reward'), 'textures/ui/pary');
	levelPanel.addButton(t(lang, 'pc.back_center'), 'textures/ui/recap_glyph_desaturated');

	player.sendForm(levelPanel, function(p, btnIndex) {
		if (btnIndex === null) return;
		if (btnIndex === 0) showAdventureLevelDetail(p);
		if (btnIndex === 1) showLevelRewardForm(p);
		if (btnIndex === 2) showPersonalCenterForm(p);
	});
}

/**
 * 显示"无可用奖励"提示弹窗
 * @param {Player} player - 玩家
 * @param {object} levelInfo - 冒险等级信息
 * @param {object} rwRange - 已领取等级范围 { min, max }
 */
function showNoRewardForm(player, levelInfo, rwRange) {
	const lang = getLocale(player.xuid);
	let content = '-------------------------\n' +
		'§c' + t(lang, 'pc.no_reward_content') + '\n' +
		'§a' + t(lang, 'pc.claimed_range') + '§f' + rwRange.min + '-' + rwRange.max + t(lang, 'pc.level_suffix') + '\n' +
		'§a' + t(lang, 'pc.current_adventure_level') + '§f' + levelInfo.level + t(lang, 'pc.level_suffix') + '\n' +
		'-------------------------\n';

	player.sendModalForm(
		'§c' + t(lang, 'pc.no_reward'),
		content,
		t(lang, 'pc.back_panel'),
		t(lang, 'pc.close'),
		function(p, res) {
			if (res === true) showAdventureLevelPanel(p);
		}
	);
}

/**
 * 显示奖励领取确认弹窗，确认后扣除经验差额并发放货币
 * @param {Player} player - 玩家
 * @param {string} xuid - 玩家XUID
 * @param {number} rewardExp - 待领取的奖励经验
 * @param {number} availableLevel - 可领取到的最高等级
 * @param {object} rwRange - 已领取等级范围
 */
function showRewardClaimForm(player, xuid, rewardExp, availableLevel, rwRange) {
	const lang = getLocale(player.xuid);
	const cn = _deps.getCurrencyName();
	let content = '-------------------------\n' +
		'§a' + t(lang, 'pc.claimable_level') + '§f' + (rwRange.max + 1) + '-' + availableLevel + t(lang, 'pc.level_suffix') + '\n' +
		'§a' + t(lang, 'pc.reward_label') + '§c' + cn + '§r：§f' + rewardExp + ' \n' +
		'§a' + t(lang, 'pc.record_level') + '§f1-' + availableLevel + t(lang, 'pc.level_suffix') + '\n' +
		'-------------------------\n' +
		'§c' + t(lang, 'pc.tip_no_repeat');

	player.sendModalForm(
		'§6' + t(lang, 'pc.claim_title'),
		content,
		t(lang, 'pc.confirm_claim'),
		t(lang, 'pc.cancel'),
		function(p, res) {
			if (!res) return;

			const claimSuccess = claimLevelReward(p, rewardExp);
			if (claimSuccess) {
				updatePlayerRewardRecord(xuid, availableLevel);
				let playerMoney = _deps.money.get(p.xuid) || 0;
				const successContent = '-------------------------\n' +
					'§a' + t(lang, 'pc.claim_success') + '\n' +
					'§a' + t(lang, 'pc.claim_level') + '§f' + (rwRange.max + 1) + '-' + availableLevel + t(lang, 'pc.level_suffix') + '\n' +
					'§a' + t(lang, 'pc.obtained') + '§c' + cn + '§r：§f' + rewardExp + ' §c' + cn + '§r\n' +
					'§a' + t(lang, 'pc.current_balance') + '§c' + cn + t(lang, 'pc.balance_suffix') + '§f' + playerMoney + '\n' +
					'-------------------------\n';

				player.sendModalForm(
					'§a' + t(lang, 'pc.claim_success_title'),
					successContent,
					t(lang, 'pc.back_panel'),
					t(lang, 'pc.close'),
					function(pp, res2) {
						if (res2 === true) showAdventureLevelPanel(pp);
					}
				);
			} else {
				const failContent = '-------------------------\n' +
					'§c' + t(lang, 'pc.claim_failed') + '\n' +
					'-------------------------\n';

				player.sendModalForm(
					'§c' + t(lang, 'pc.claim_failed_title'),
					failContent,
					t(lang, 'pc.back_panel'),
					t(lang, 'pc.close'),
					function(pp, res2) {
						if (res2 === true) showAdventureLevelPanel(pp);
					}
				);
			}
		}
	);
}

/**
 * 处理等级奖励领取逻辑：计算可领取范围和奖励经验，无奖励则显示提示
 * @param {Player} player - 玩家
 */
function showLevelRewardForm(player) {
	const lang = getLocale(player.xuid);
	let xuid = player.xuid;
	let levelInfo = player.adventureLevelInfo;
	const rwRange = getPlayerRewardRange(xuid);
	// 可领取的最大等级不超过经验表上限
	const maxClaimLevel = Math.min(levelInfo.level, _levelUpExp.length - 1);
	let availableLevel = maxClaimLevel > rwRange.max ? maxClaimLevel : 0;

	if (availableLevel === 0) {
		showNoRewardForm(player, levelInfo, rwRange);
		return;
	}

	// 奖励经验 = 新上限的累计经验 - 旧上限的累计经验
	const oldTotalExp = getTotalExpByLevel(rwRange.max);
	const newTotalExp = getTotalExpByLevel(availableLevel);
	const rewardExp = newTotalExp - oldTotalExp;

	showRewardClaimForm(player, xuid, rewardExp, availableLevel, rwRange);
}

// ============ UID 搜索与列表 ============

/**
 * 显示UID搜索输入表单
 * @param {Player} player - 玩家
 */
function showUidSearchInputForm(player) {
	const lang = getLocale(player.xuid);
	const inputForm = mc.newCustomForm();
	inputForm.setTitle(t(lang, 'pc.uid_search'));
	inputForm.addInput(t(lang, 'pc.input_uid'), t(lang, 'pc.input_uid_hint'), '');

	player.sendForm(inputForm, function(p, inputData) {
		if (inputData === null) return;
		const inputUidStr = inputData[0];
		const targetUid = parseInt(inputUidStr);
		if (isNaN(targetUid) || inputUidStr.trim() === '') {
			p.tell(t(lang, 'pc.invalid_uid'), 1);
			return;
		}
		showUidSearchResultForm(p, targetUid);
	});
}

/**
 * 显示UID搜索结果弹窗
 * @param {Player} player - 玩家
 * @param {number} targetUid - 要搜索的UID
 */
function showUidSearchResultForm(player, targetUid) {
	const lang = getLocale(player.xuid);
	let playerInfo = findPlayerByUid(targetUid);
	let formTitle, formContent;

	if (playerInfo) {
		formTitle = '§a' + t(lang, 'pc.search_result');
		formContent =
			'§a' + t(lang, 'pc.uid_label') + playerInfo.uid + '\n' +
			'§a' + t(lang, 'pc.player_name_label') + '§f' + (playerInfo.name || t(lang, 'pc.unknown')) + '\n' +
			'§a' + t(lang, 'pc.level_label') + '§f' + (playerInfo.adventureLevel || 1) + t(lang, 'pc.level_suffix') + '\n' +
			'§a' + t(lang, 'pc.register_time') + '§f' + (playerInfo.registerTime || t(lang, 'pc.unknown')) + '\n';
	} else {
		formTitle = '§c' + t(lang, 'pc.search_result');
		formContent = '§c' + t(lang, 'pc.not_found') + targetUid + t(lang, 'pc.not_found2');
	}

	player.sendModalForm(
		formTitle,
		formContent,
		t(lang, 'pc.back_search'),
		t(lang, 'pc.close'),
		function(p, res) {
			if (res === true) showUidSearchInputForm(p);
		}
	);
}

/**
 * 显示UID列表（分页），每页20人，支持翻页
 * @param {Player} player - 玩家
 * @param {number} [currentPage=1] - 当前页码（1-based）
 */
function showUidListForm(player, currentPage) {
	const lang = getLocale(player.xuid);
	currentPage = currentPage || 1;
	const allPlayers = getAllPlayersSorted();
	const pageSize = 20;
	const totalPlayers = allPlayers.length;
	const totalPages = Math.max(1, Math.ceil(totalPlayers / pageSize));
	currentPage = Math.min(Math.max(currentPage, 1), totalPages);

	const listForm = mc.newSimpleForm();
	listForm.setTitle(t(lang, 'pc.uid_list') + currentPage + t(lang, 'pc.uid_list_page') + totalPages + t(lang, 'pc.uid_list_suffix'));

	let formContent = '§a' + t(lang, 'pc.player_uid_list') + '\n-------------------------\n';
	const startIndex = (currentPage - 1) * pageSize;
	const endIndex = Math.min(startIndex + pageSize, totalPlayers);
	const currentPagePlayers = allPlayers.slice(startIndex, endIndex);

	currentPagePlayers.forEach(function(item) {
		formContent +=
			'§a' + t(lang, 'pc.player_label') + '§f' + (item.name || t(lang, 'pc.unknown')) + '\n' +
			'§e' + t(lang, 'pc.uid_value_label') + (item.uid || t(lang, 'pc.unassigned')) + '\n' +
			'§b' + t(lang, 'pc.register_time') + '§f' + (item.registerTime || t(lang, 'pc.unknown')) + '\n\n';
	});

	listForm.setContent(formContent);
	const buttonIndexMap = { prev: -1, close: -1, next: -1 };

	if (currentPage > 1) {
		listForm.addButton(t(lang, 'pc.prev_page'), 'textures/ui/arrow_left');
		buttonIndexMap.prev = 0;
	}
	listForm.addButton(t(lang, 'pc.close'), 'textures/ui/cancel');
	buttonIndexMap.close = currentPage > 1 ? 1 : 0;
	if (currentPage < totalPages) {
		listForm.addButton(t(lang, 'pc.next_page'), 'textures/ui/arrow_right');
		buttonIndexMap.next = currentPage > 1 ? 2 : 1;
	}

	player.sendForm(listForm, function(p, buttonIndex) {
		if (buttonIndex === null) return;
		if (buttonIndex === buttonIndexMap.prev) showUidListForm(p, currentPage - 1);
		if (buttonIndex === buttonIndexMap.next) showUidListForm(p, currentPage + 1);
	});
}

// ============ 个人中心 UI ============

/**
 * 打开游戏内主菜单（委托给 menu.js 模块）
 * 保持此函数以兼容外部模块引用
 * @param {Player} player - 玩家
 */
function openMainMenu(player) {
	const lang = getLocale(player.xuid);
	if (_deps.menuModule && _deps.menuModule.showMainMenu) {
		_deps.menuModule.showMainMenu(player);
	}
}

/**
 * 显示个人中心面板，包含10个功能入口（信息/好友/消息/邮件/冒险等级/统计/属性/偏好/头像/返回）
 * 未读消息和邮件数量显示在按钮文本中
 * @param {Player} player - 玩家
 */
function showPersonalCenterForm(player) {
	const lang = getLocale(player.xuid);
	let playerXUID = player.xuid;
	let levelInfo = player.adventureLevelInfo;
	let playerMoney = _deps.money ? _deps.money.get(playerXUID) || 0 : 0;

	const centerForm = mc.newSimpleForm();
	centerForm.setTitle('§a' + t(lang, 'pc.personal_center'));
	centerForm.setContent(
		'§a' + t(lang, 'pc.player_name_display') + player.name + '\n' +
		'§a' + t(lang, 'pc.cash_label') + '§e' + playerMoney + ' ' + t(lang, 'pc.cash_suffix') + '§c' + _deps.getCurrencyName() + '§r\n' +
		'-------------------------\n' +
		'§a' + t(lang, 'pc.select_function')
	);

	const avatarUrl = _deps.getPlayerAvatarUrl(playerXUID);
	const unreadMsgCount = _deps.friendModule.getUnreadMessageCount(playerXUID);
	const unreadMailCount = _deps.mailModule.getUnreadMailCount(playerXUID);

	centerForm.addButton(t(lang, 'pc.btn_info'), avatarUrl);
	centerForm.addButton(t(lang, 'pc.btn_friends'), 'textures/ui/FriendsIcon');
	centerForm.addButton(t(lang, 'pc.btn_messages') + (unreadMsgCount > 0 ? '§c(' + unreadMsgCount + ')' : ''), 'textures/ui/Feedback');
	centerForm.addButton(t(lang, 'pc.btn_mail') + (unreadMailCount > 0 ? '§c(' + unreadMailCount + ')' : ''), 'textures/ui/Envelope');
	centerForm.addButton(t(lang, 'pc.btn_level'), 'textures/ui/achievements_pause_menu_icon');
	centerForm.addButton(t(lang, 'pc.btn_stats'), 'textures/ui/copy');
	centerForm.addButton(t(lang, 'pc.btn_settings'), 'textures/ui/color_picker');
	centerForm.addButton(t(lang, 'pc.btn_avatar'), 'textures/ui/dressing_room_customization');
	centerForm.addButton(t(lang, 'pc.btn_back_menu'), 'textures/ui/recap_glyph_desaturated');

	player.sendForm(centerForm, function(p, buttonIndex) {
		if (buttonIndex === null) return;
		if (buttonIndex === 0) showPersonalInfoForm(p);
		if (buttonIndex === 1) _deps.friendModule.showMyFriendsForm(p);
		if (buttonIndex === 2) _deps.friendModule.showMyMessagesForm(p);
		if (buttonIndex === 3) _deps.mailModule.showMailSystemForm(p);
		if (buttonIndex === 4) showAdventureLevelPanel(p);
		if (buttonIndex === 5) showDataStatisticsForm(p);
		if (buttonIndex === 6) showPlayerSettingsForm(p);
		if (buttonIndex === 7) _deps.showAvatarSettingsForm(p);
		if (buttonIndex === 8) openMainMenu(p);
	});
}

/**
 * 显示个人信息面板（名称、UID、冒险等级、注册时间）
 * @param {Player} player - 玩家
 */
function showPersonalInfoForm(player) {
	const lang = getLocale(player.xuid);
	let playerXUID = player.xuid;
	let pd = _deps.getPlayerData();
	let playerInfo = pd.players[playerXUID] || {};
	let levelInfo = player.adventureLevelInfo;

	const infoForm = mc.newSimpleForm();
	infoForm.setTitle('§a' + t(lang, 'pc.info_title'));

	let content = '-------------------------\n';
	content += '§a' + t(lang, 'pc.player_name') + '§f' + player.name + '\n';
	content += '§a' + t(lang, 'pc.uid_label') + '§f' + player.uid + '\n';
	content += '§a' + t(lang, 'pc.adventure_level_info') + '§f' + levelInfo.level + t(lang, 'pc.level_suffix') + '\n';
	content += '§a' + t(lang, 'pc.register_time') + '§f' + (playerInfo.registerTime || t(lang, 'pc.unknown')) + '\n';
	content += '-------------------------\n';

	infoForm.setContent(content);
	infoForm.addButton(t(lang, 'pc.back_center_btn'), 'textures/ui/recap_glyph_desaturated');

	player.sendForm(infoForm, function(p, buttonIndex) {
		if (buttonIndex === null) return;
		if (buttonIndex === 0) showPersonalCenterForm(p);
	});
}

/**
 * 显示数据统计面板，展示玩家的各项游戏数据（挖掘/放置/击杀/死亡/游玩时长等）
 * @param {Player} player - 玩家
 */
function showDataStatisticsForm(player) {
	const lang = getLocale(player.xuid);
	let playerXUID = player.xuid;
	let pd = _deps.getPlayerData();
	const pCount = (pd.players[playerXUID] && pd.players[playerXUID].count) || {};
	const levelInfo = player.adventureLevelInfo;
	const playerMoney = _deps.money ? _deps.money.get(playerXUID) || 0 : 0;

	const statsForm = mc.newSimpleForm();
	statsForm.setTitle('§6' + t(lang, 'pc.stats_title'));

	let content = '-------------------------\n';
	content += '§a' + t(lang, 'pc.player_name') + '§f' + player.name + '\n';
	content += '§a' + t(lang, 'pc.uid_label') + '§f' + player.uid + '\n';
	content += '§a' + t(lang, 'pc.adventure_level_info') + '§f' + levelInfo.level + t(lang, 'pc.level_suffix') + '\n';
	content += '§a' + t(lang, 'pc.cumulative_exp') + '§f' + levelInfo.totalExp + t(lang, 'pc.points_suffix') + '\n';
	content += '§a' + t(lang, 'pc.cash_label') + '§e' + playerMoney + ' ' + t(lang, 'pc.cash_suffix') + '§c' + _deps.getCurrencyName() + '§r\n';
	content += '§a' + t(lang, 'pc.play_time') + '§f' + U.formatTime(pCount.playTime || 0) + '\n';
	content += '§a' + t(lang, 'pc.blocks_mined') + '§f' + (pCount.mining || 0) + t(lang, 'pc.item_count_suffix') + '\n';
	content += '§a' + t(lang, 'pc.blocks_placed') + '§f' + (pCount.placing || 0) + t(lang, 'pc.item_count_suffix') + '\n';
	content += '§a' + t(lang, 'pc.players_killed') + '§f' + (pCount.kills || 0) + t(lang, 'pc.times_suffix') + '\n';
	content += '§a' + t(lang, 'pc.deaths_count') + '§f' + (pCount.deaths || 0) + t(lang, 'pc.times_suffix') + '\n';
	content += '-------------------------\n';

	statsForm.setContent(content);
	statsForm.addButton(t(lang, 'pc.back_center_btn'), 'textures/ui/recap_glyph_desaturated');

	player.sendForm(statsForm, function(p, buttonIndex) {
		if (buttonIndex === null) return;
		if (buttonIndex === 0) showPersonalCenterForm(p);
	});
}

/**
 * 显示网络信息面板（IP、网络类型、延迟、丢包率、设备系统）
 * 管理员（permLevel !== 0）额外显示所有在线玩家的IP列表
 * @param {Player} player - 玩家
 */
function showNetworkInfoForm(player) {
	const lang = getLocale(player.xuid);
	const playerXUID = player.xuid;
	const pd = _deps.getPlayerData();
	const playerInfo = pd.players[playerXUID] || {};
	const device = player.getDevice();

	// 优先显示已获取的真实公网 IP，未获取时回退连接 IP
	const deviceIp = (device && device.ip) ? U.normalizeIp(device.ip) : '';
	const ip = playerInfo.lastIp ? U.normalizeIp(playerInfo.lastIp) : (deviceIp || t(lang, 'pc.unknown'));
	let networkType = U.getNetworkType(ip);
	let avgPing = (device && device.avgPing !== undefined) ? device.avgPing : 'N/A';
	let avgPacketLoss = (device && device.avgPacketLoss !== undefined) ? (device.avgPacketLoss * 100).toFixed(1) + '%' : 'N/A';
	let os = (device && device.os) ? device.os : t(lang, 'pc.unknown');
	if (os === 'Win32') os = 'GDK';

	let networkTypeColor = '§f';
	if (networkType === t(lang, 'pc.relay')) networkTypeColor = '§e';
	else if (networkType === t(lang, 'pc.lan')) networkTypeColor = '§b';
	else if (networkType === t(lang, 'pc.public_ipv4')) networkTypeColor = '§a';
	else if (networkType === t(lang, 'pc.public_ipv6')) networkTypeColor = '§d';

	// 延迟颜色：>200ms红, >95ms黄, 否则绿
	let pingColor = '§a';
	if (typeof avgPing === 'number') {
		if (avgPing > 200) pingColor = '§c';
		else if (avgPing > 95) pingColor = '§6';
	}

	// 丢包率颜色：>5%红, >1%黄, 否则绿
	let packetLossColor = '§a';
	if (typeof avgPacketLoss === 'string' && avgPacketLoss !== 'N/A') {
		const lossVal = parseFloat(avgPacketLoss);
		if (lossVal > 5) packetLossColor = '§c';
		else if (lossVal > 1) packetLossColor = '§6';
	}

	const gui = mc.newSimpleForm();
	gui.setTitle('§9' + t(lang, 'pc.network_title'));

	let content = '-------------------------\n';
	content += '§a' + t(lang, 'pc.player_name_display') + '§f' + player.name + '\n';
	content += '§a' + t(lang, 'pc.uid_label') + '§f' + (playerInfo.uid || t(lang, 'pc.unknown')) + '\n';
	content += '§a' + t(lang, 'pc.ip_address') + '§f' + ip + '\n';
	content += '§a' + t(lang, 'pc.network_type') + '§f' + networkTypeColor + networkType + '\n';
	content += '§a' + t(lang, 'pc.avg_latency') + '§f' + pingColor + avgPing + 'ms\n';
	content += '§a' + t(lang, 'pc.avg_packet_loss') + '§f' + packetLossColor + avgPacketLoss + '%%\n';
	content += '§a' + t(lang, 'pc.device_os') + '§f' + os + '\n';
	content += '-------------------------\n';

	// 管理员可见：列出所有在线玩家的IP信息
	if (player.permLevel !== 0) {
		const onlinePlayers = mc.getOnlinePlayers();
		const otherPlayers = onlinePlayers.filter(function(p) { return p.xuid !== playerXUID; });
		if (otherPlayers.length > 0) {
			content += '\n§6§l' + t(lang, 'pc.online_ips') + '\n';
			content += '-------------------------\n';
			otherPlayers.forEach(function(p) {
				const pDevice = p.getDevice();
				const pInfo = pd.players[p.xuid] || {};
				const pDeviceIp = (pDevice && pDevice.ip) ? U.normalizeIp(pDevice.ip) : '';
				// 优先显示真实公网 IP，未获取时回退连接 IP
				const pIp = pInfo.lastIp ? U.normalizeIp(pInfo.lastIp) : (pDeviceIp || t(lang, 'pc.unknown'));
				const pType = U.getNetworkType(pIp);
				const pPing = (pDevice && pDevice.avgPing !== undefined) ? pDevice.avgPing + 'ms' : 'N/A';
				content += '§b' + p.name + ' §f- ' + pIp + ' §f(' + pType + ' §a' + pPing + '§f)\n';
			});
			content += '-------------------------\n';
		}
	}

	gui.setContent(content);
	gui.addButton(t(lang, 'pc.close'), 'textures/ui/cancel');

	player.sendForm(gui, function(p, id) {
		if (id === null) return;
	});
}

/**
 * 显示个人偏好设置表单，基于 PLAYER_SETTINGS_SCHEMA 动态生成开关控件
 * 只有值实际变更的设置才会写入并通知玩家
 * @param {Player} player - 玩家
 */
function showPlayerSettingsForm(player) {
	const lang = getLocale(player.xuid);
	let xuid = player.xuid;
	const settingsForm = mc.newCustomForm();
	settingsForm.setTitle('§6' + t(lang, 'pc.settings_title'));
	const switchIndices = [];  // 记录每个开关在表单数据中的索引及其对应key
	const dropdownIndices = []; // 记录每个下拉菜单在表单数据中的索引及其对应key
	let dataIdx = 0;
	const schema = getPlayerSettingsSchema(lang);

	// 动态获取支持的语言列表
	const supportedLocales = _deps.getSupportedLocales ? _deps.getSupportedLocales() : ['zh_CN'];

	// 从语言文件中读取语言名称和作者信息
	function getLocaleInfo(locale) {
		try {
			const langData = _deps.loadLocale ? _deps.loadLocale(locale) : null;
			if (langData && langData._meta) {
				return {
					name: langData._meta.language || locale,
					author: langData._meta.author || ''
				};
			}
		} catch (e) {}
		return { name: locale, author: '' };
	}

	for (let i = 0; i < schema.length; i++) {
		const item = schema[i];
		if (item.type === 'label') {
			settingsForm.addLabel(item.text);
			dataIdx++;
		} else if (item.type === 'dropdown') {
			// 如果是语言选择下拉菜单，使用动态语言列表
			if (item.key === 'locale') {
				const currentVal = _deps.getPlayerSetting(xuid, item.key) || 'zh_CN';
				const currentIdx = supportedLocales.indexOf(currentVal);
				const localeNames = {};
				const optionLabels = supportedLocales.map(function(locale) {
					const info = getLocaleInfo(locale);
					localeNames[locale] = info.name;
					return info.author ? info.name + ' - ' + info.author : info.name;
				});
				settingsForm.addDropdown(item.label, optionLabels, currentIdx >= 0 ? currentIdx : 0, "Translation is not necessarily 100% accurate.");
				dropdownIndices.push({
					idx: dataIdx,
					key: item.key,
					label: item.label,
					options: supportedLocales,
					optionLabels: optionLabels,
					localeNames: localeNames
				});
			} else {
				const currentVal = _deps.getPlayerSetting(xuid, item.key);
				const currentIdx = item.options.indexOf(currentVal);
				settingsForm.addDropdown(item.label, item.optionLabels || item.options, currentIdx >= 0 ? currentIdx : 0);
				dropdownIndices.push({
					idx: dataIdx,
					key: item.key,
					label: item.label,
					options: item.options
				});
			}
			dataIdx++;
		} else {
			settingsForm.addSwitch(item.label, _deps.getPlayerSetting(xuid, item.key));
			switchIndices.push({
				idx: dataIdx,
				key: item.key,
				label: item.label
			});
			dataIdx++;
		}
	}
	player.sendForm(settingsForm, function(p, data) {
		if (data == null || data === undefined) {
			showPersonalCenterForm(p);
			return;
		}
		if (!Array.isArray(data)) {
			showPlayerSettingsForm(p);
			return;
		}
		// 对比新旧值，仅对变更项调用 setPlayerSetting
		let changed = false;
		for (let j = 0; j < switchIndices.length; j++) {
			const si = switchIndices[j];
			const newVal = Boolean(data[si.idx]);
			const oldVal = _deps.getPlayerSetting(xuid, si.key);
			if (newVal !== oldVal) {
				_deps.setPlayerSetting(xuid, si.key, newVal);
				// 去掉Minecraft颜色代码后通知玩家
				p.tell(t(lang, 'pc.tag_prefix') + ' §a' + si.label.replace(/§./g, '') + t(lang, 'pc.setting_' + (newVal ? 'enabled' : 'disabled')) + '！');
				changed = true;
			}
		}
		for (let k = 0; k < dropdownIndices.length; k++) {
			const di = dropdownIndices[k];
			const selectedIdx = data[di.idx];
			const newVal = di.options[selectedIdx];
			const oldVal = _deps.getPlayerSetting(xuid, di.key);
			if (newVal !== oldVal && newVal !== undefined) {
				_deps.setPlayerSetting(xuid, di.key, newVal);
				// 显示语言名称而非代码
				var displayVal = di.localeNames ? (di.localeNames[newVal] || newVal) : (di.optionLabels ? di.optionLabels[selectedIdx] : newVal);
				p.tell(t(lang, 'pc.tag_prefix') + ' §a' + di.label.replace(/§./g, '') + t(lang, 'pc.setting_modified') + displayVal + '！');
				changed = true;
			}
		}
		if (changed) {
			p.sendModalForm('§a' + t(lang, 'pc.settings_success'), '§a' + t(lang, 'pc.settings_success_msg') + '\n\n' + t(lang, 'pc.select_action'), t(lang, 'pc.back_center_btn'), t(lang, 'pc.close'), function(pl, result) {
				if (result) showPersonalCenterForm(pl);
			});
		} else {
			showPersonalCenterForm(p);
		}
	});
}

module.exports = {
	init: init,
	setLevelUpExp: setLevelUpExp,
	installPrototypeExtensions: installPrototypeExtensions,

	// 工具函数 — 供 index.js 事件监听器使用
	obtainStatBlock: obtainStatBlock,
	bumpStat: bumpStat,
	getPlayerExpByXuid: getPlayerExpByXuid,
	calculateAdventureLevel: calculateAdventureLevel,
	findPlayerByUid: findPlayerByUid,
	getAllPlayersSorted: getAllPlayersSorted,

	// UI入口 — 供命令注册和菜单使用
	openMainMenu: openMainMenu,
	showPersonalCenterForm: showPersonalCenterForm,
	showAdventureLevelPanel: showAdventureLevelPanel,
	showUidSearchInputForm: showUidSearchInputForm,
	showUidListForm: showUidListForm,
	showNetworkInfoForm: showNetworkInfoForm,
	showLevelRewardForm: showLevelRewardForm,
	showPlayerSettingsForm: showPlayerSettingsForm
};
