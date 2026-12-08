<p align="center">
  <img alt="logo" src="https://raw.githubusercontent.com/jionychiow/mdserver-web/master/web/static/logo.png" height="140" />
  <h3 align="center">mdserver-web</h3>
  <p align="center">一款简单的 Linux 面板服务 · 推荐 Debian 13</p>
</p>

## 简介

本仓库是 [jionychiow/mdserver-web](https://github.com/jionychiow/mdserver-web) 维护分支，基于 mdserver-web 上游代码，针对 Debian 13、Python 3.13、PHP 8.6、大模型文件上传和自动化安装脚本做了持续修复。

- 提供 SSH 终端、网站/文件管理、插件化软件安装
- 软件版本自动探测官方最新稳定版
- 数据库通过面板源码安装，不依赖系统 apt 版本

## 本分支的主要改动

- **Debian 13 兼容**：官方 deb822 源、DNS 修复；Python 3.13 使用内置 `tomllib`，依赖不写死旧版本
- **下载链路**：优先 GitHub 直连，带实时进度、gzip/xz/zip/SHA256 校验、残包自动重下，失败后降级代理与国内镜像
- **版本自适应**：PHP 8.6、OpenResty/OpenSSL、MariaDB/MySQL 自动识别官方最新稳定版
- **文件上传**：大文件分片上传（8MB/片，断点续传），显示真实失败原因；文件管理器可访问 `/root`
- **安全加固**：CSRF 双提交校验、路径穿越/SSRF/命令注入防护、插件回调禁用 `eval`
- **脚本健壮性**：更新前备份并校验归档、安装完成后正常退出、全项目改用 `apt-get` 消除 CLI 警告
- **防火墙控制**：自动识别 firewalld/ufw/iptables（装卸后无需重启面板），开关轮询复核真实状态，放行端口自动接管，附自检脚本 `scripts/check_firewall.sh`

## 快速开始

### 安装

```bash
MW_REPO_OWNER=jionychiow bash <(curl -fsSL https://raw.githubusercontent.com/jionychiow/mdserver-web/master/scripts/install.sh)
```

### 更新

```bash
MW_REPO_OWNER=jionychiow bash <(curl -fsSL https://raw.githubusercontent.com/jionychiow/mdserver-web/master/scripts/update.sh)
```

> 请勿使用面板内的“更新”按钮：它会拉取上游 `midoks/mdserver-web` 代码，覆盖本分支的修复。

### 卸载

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/jionychiow/mdserver-web/master/scripts/uninstall.sh)
```

## 常用命令

```bash
mw            # 面板管理菜单
mw default    # 查看面板地址、用户名与密码
mw start      # 启动面板
mw stop       # 停止面板
mw restart    # 重启面板
```

完整命令见 [cmd.md](cmd.md)。

防火墙自检（确认面板认对了后端）：

```bash
bash /www/server/mdserver-web/scripts/check_firewall.sh
```

## 主要插件

OpenResty、PHP 8.6、MySQL、MariaDB、PostgreSQL、MongoDB、Redis、Memcached、phpMyAdmin、Pure-FTPd、Gogs、Rsync 等，均可在面板中安装与管理。

## 文档

- [兼容性测试报告](compatibility.md)
- [常用命令说明](cmd.md)
- [安全说明](SECURITY.md)

## 授权许可

本项目采用 Apache-2.0 许可证，详见 [LICENSE](LICENSE)。
