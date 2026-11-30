/**
 * NECE 工具函数测试
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
// node:test 迁移：保留原有 assert* 断言别名，避免逐行改写断言
const assertEqual = assert.strictEqual;
const assertTruthy = assert.ok;
const assertFalsy = (value, msg) => assert.ok(!value, msg);
const path = require('path');
const U = require(path.join(__dirname, '..', '..', 'src', 'utils'));

test('ensureDir 创建目录', function() {
    const testPath = 'plugins/NECE/test_temp/dir';
    U.ensureDir(testPath);
    const fs = require('fs');
    assertTruthy(fs.existsSync('plugins/NECE/test_temp'), '目录应该被创建');
    // 清理
    fs.rmSync('plugins/NECE/test_temp', { recursive: true, force: true });
});

test('formatTime 格式化秒数', function() {
    // formatTime 接受秒数，不是毫秒
    assertEqual(U.formatTime(1), '1秒');
    assertEqual(U.formatTime(60), '1分');
    assertEqual(U.formatTime(3600), '1小时');
    assertEqual(U.formatTime(86400), '1天');
});

test('formatTime 复合时间', function() {
    assertEqual(U.formatTime(90061), '1天1小时1分1秒');
    assertEqual(U.formatTime(3661), '1小时1分1秒');
});

test('getCurrentTimeString 返回字符串', function() {
    const result = U.getCurrentTimeString();
    assertTruthy(typeof result === 'string', '应该返回字符串');
    assertTruthy(result.includes('.'), '应该包含点分隔符');
});

test('isInteger 正整数字符串检测', function() {
    // isInteger 检查的是字符串是否为正整数
    assertTruthy(U.isInteger('123'));
    assertTruthy(U.isInteger('1'));
    assertFalsy(U.isInteger('0'));
    assertFalsy(U.isInteger('-123'));
    assertFalsy(U.isInteger('123.456'));
    assertFalsy(U.isInteger('abc'));
});

test('detectIPv6 IPv6检测', function() {
    assertTruthy(U.detectIPv6('::1'));
    assertTruthy(U.detectIPv6('2001:db8::1'));
    assertFalsy(U.detectIPv6('192.168.1.1'));
});

test('stripIpPort 去除端口', function() {
    assertEqual(U.stripIpPort('192.168.1.1:19132'), '192.168.1.1');
    assertEqual(U.stripIpPort('192.168.1.1'), '192.168.1.1');
});

test('getNetworkType 网络类型', function() {
    // 回环地址归类为中续转发
    assertEqual(U.getNetworkType('::1'), '中续转发');
    assertEqual(U.getNetworkType('127.0.0.1'), '中续转发');
    // 内网IP返回"内网连接"
    assertEqual(U.getNetworkType('192.168.1.1'), '内网连接');
    // IPv4 映射地址按还原后的 IPv4 判断
    assertEqual(U.getNetworkType('::ffff:192.168.1.1'), '内网连接');
    assertEqual(U.getNetworkType('::ffff:8.8.8.8'), '公网IPv4');
    assertEqual(U.getNetworkType('2001:db8::1'), '公网IPv6');
});

test('normalizeIp 归一化地址', function() {
    assertEqual(U.normalizeIp('127.0.0.1:19132'), '127.0.0.1');
    assertEqual(U.normalizeIp('192.168.1.1'), '192.168.1.1');
    assertEqual(U.normalizeIp('::ffff:192.168.1.1'), '192.168.1.1');
    assertEqual(U.normalizeIp('[::1]:19132'), '::1');
    assertEqual(U.normalizeIp('::1'), '::1');
    assertEqual(U.normalizeIp('2001:db8::1'), '2001:db8::1');
    assertEqual(U.normalizeIp(''), '');
});

test('isPrivateIp 内网与回环判定', function() {
    // 私有网段
    assertTruthy(U.isPrivateIp('10.0.0.5'));
    assertTruthy(U.isPrivateIp('172.16.0.1'));
    assertTruthy(U.isPrivateIp('172.31.255.255'));
    assertFalsy(U.isPrivateIp('172.32.0.1'));
    assertTruthy(U.isPrivateIp('192.168.1.1'));
    assertTruthy(U.isPrivateIp('169.254.10.10'));
    // 回环与未指定
    assertTruthy(U.isPrivateIp('127.0.0.1'));
    assertTruthy(U.isPrivateIp('127.0.0.1:19132'));
    assertTruthy(U.isPrivateIp('0.0.0.0'));
    assertTruthy(U.isPrivateIp('::1'));
    assertTruthy(U.isPrivateIp('[::1]:19132'));
    assertTruthy(U.isPrivateIp('::ffff:192.168.1.1'));
    // 公网
    assertFalsy(U.isPrivateIp('8.8.8.8'));
    assertFalsy(U.isPrivateIp('223.5.5.5'));
    assertFalsy(U.isPrivateIp(''));
});

test('isLoopbackIp 回环判定', function() {
    assertTruthy(U.isLoopbackIp('127.0.0.1'));
    assertTruthy(U.isLoopbackIp('127.1.2.3'));
    assertTruthy(U.isLoopbackIp('::1'));
    assertTruthy(U.isLoopbackIp('[::1]:19132'));
    assertTruthy(U.isLoopbackIp('::ffff:127.0.0.1'));
    assertFalsy(U.isLoopbackIp('192.168.1.1'));
    assertFalsy(U.isLoopbackIp('8.8.8.8'));
    assertFalsy(U.isLoopbackIp(''));
});

test('cleanFormatting 清理格式代码', function() {
    assertEqual(U.cleanFormatting('§a测试§r'), '测试');
    assertEqual(U.cleanFormatting('普通文本'), '普通文本');
});
