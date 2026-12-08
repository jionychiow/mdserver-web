#!/bin/bash
# -----------------------------------------------------------------------------
# 面板防火墙后端自检
# 用途：识别系统当前实际可用的防火墙后端（firewalld/ufw/iptables），
#       并验证面板 web/utils/firewall.py 的识别结果是否一致、状态是否正常。
# 用法：bash check_firewall.sh
# -----------------------------------------------------------------------------
PATH=/bin:/sbin:/usr/bin:/usr/sbin:/usr/local/bin:/usr/local/sbin
export LC_ALL="en_US.UTF-8"

PANEL_DIR="${PANEL_DIR:-/www/server/mdserver-web}"
if [ ! -d "$PANEL_DIR/web" ]; then
    echo "未找到面板目录: $PANEL_DIR/web"
    echo "请用 PANEL_DIR=/实际路径 bash $0 指定"
    exit 1
fi

echo "===== 1. 系统已安装的防火墙后端 ====="
for c in firewall-cmd ufw iptables nft; do
    if command -v "$c" >/dev/null 2>&1; then
        echo "  [已安装] $c -> $(command -v "$c")"
    fi
done

echo ""
echo "===== 2. 服务运行状态 ====="
for s in firewalld ufw iptables nftables; do
    # 不要用 `|| echo unknown`：systemctl 对未安装/未运行的服务返回非 0，
    # 会把 "unknown" 拼进已输出的值里造成换行错乱。
    st=$(systemctl is-active "$s" 2>/dev/null)
    [ -z "$st" ] && st="not-found"
    en=$(systemctl is-enabled "$s" 2>/dev/null)
    [ -z "$en" ] && en="not-found"
    printf "  %-10s active=%-10s enabled=%s\n" "$s" "$st" "$en"
done

echo ""
echo "===== 3. 面板识别结果（调用面板真实代码） ====="
PY="$PANEL_DIR/bin/python3"
[ -x "$PY" ] || PY="python3"
export MW_PANEL_DIR="$PANEL_DIR"
cd "$PANEL_DIR/web" || exit 1
"$PY" - <<'PYEOF' 2>&1
import os
panel_dir = os.environ.get('MW_PANEL_DIR', '/www/server/mdserver-web')
try:
    from utils.firewall import Firewall
    f = Firewall.instance()
    f._detect()
    print("  面板识别: firewalld=%s ufw=%s iptables=%s" % (
        f._Firewall__isFirewalld, f._Firewall__isUfw, f._Firewall__isIptables))
    print("  面板判定防火墙状态: %s" % ("开启/active" if f.getFwStatus() else "关闭/inactive"))
except Exception as e:
    print("  面板代码加载失败: %s" % e)
    print("  请确认面板依赖完整，或先执行: cd %s && pip install -r requirements.txt" % panel_dir)
PYEOF

echo ""
echo "===== 4. 结论 ====="
if command -v firewall-cmd >/dev/null 2>&1; then
    echo "  系统存在 firewalld：面板应识别 firewalld=True，其余 False。"
elif command -v ufw >/dev/null 2>&1; then
    echo "  系统存在 ufw：面板应识别 ufw=True。"
elif command -v iptables >/dev/null 2>&1 || [ -f /usr/lib/systemd/system/iptables.service ] || [ -f /lib/systemd/system/iptables.service ]; then
    echo "  系统仅有 iptables：面板应识别 iptables=True（需 iptables.service 才能开关）。"
elif command -v nft >/dev/null 2>&1; then
    echo "  系统仅安装了 nftables 工具（nft），但未安装 firewalld/ufw/iptables.service。"
    echo "  nftables 是底层框架，面板需要 firewalld 这类前端才能开关与放行端口，"
    echo '  所以面板识别为"无后端"、开关提示安装 firewalld，是正常行为。'
    echo "  如需面板可控防火墙：apt-get update && apt-get install -y firewalld"
    echo "  装完无需重启面板，重新打开防火墙页面即可自动识别。"
else
    echo "  系统未检测到任何防火墙后端：面板开关会提示安装 firewalld，这是正常行为。"
    echo "  如需防火墙：apt-get update && apt-get install -y firewalld"
    echo "  装完无需重启面板，重新打开防火墙页面即可自动识别。"
fi
echo "  若第 3 步识别结果与上面不一致，说明面板代码未更新，请执行更新命令后再试。"
