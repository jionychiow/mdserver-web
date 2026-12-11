#!/bin/bash
PATH=/bin:/sbin:/usr/bin:/usr/sbin:/usr/local/bin:/usr/local/sbin:~/bin:/opt/homebrew/bin
export PATH

curPath=`pwd`
rootPath=$(dirname "$curPath")
rootPath=$(dirname "$rootPath")
serverPath=$(dirname "$rootPath")

# cd /www/server/mdserver-web/plugins/phpmyadmin && bash install.sh install 5.2.3
# cd /www/server/mdserver-web/plugins/phpmyadmin && bash install.sh install latest
# cd /www/server/mdserver-web && python3 plugins/phpmyadmin/index.py start

# 版本探测与下载库（官方源优先 -> 代理 -> 镜像）
[ -f ${rootPath}/scripts/lib_version.sh ] && source ${rootPath}/scripts/lib_version.sh 2>/dev/null
[ -f ${rootPath}/scripts/lib_download.sh ] && source ${rootPath}/scripts/lib_download.sh 2>/dev/null

if [ -f ${rootPath}/bin/activate ];then
	. ${rootPath}/bin/activate
fi

if [ "$sys_os" = "Darwin" ];then
	BAK='_bak'
else
	BAK=''
fi

sysName=`uname`
echo "use system: ${sysName}"

if [ "${sysName}" = "Darwin" ]; then
	OSNAME='macos'
elif grep -Eqi "CentOS" /etc/issue || grep -Eq "CentOS" /etc/*-release; then
	OSNAME='centos'
elif grep -Eqi "Fedora" /etc/issue || grep -Eq "Fedora" /etc/*-release; then
	OSNAME='fedora'
elif grep -Eqi "Debian" /etc/issue || grep -Eq "Debian" /etc/*-release; then
	OSNAME='debian'
elif grep -Eqi "Ubuntu" /etc/issue || grep -Eq "Ubuntu" /etc/*-release; then
	OSNAME='ubuntu'
elif grep -Eqi "Raspbian" /etc/issue || grep -Eq "Raspbian" /etc/*-release; then
	OSNAME='raspbian'
else
	OSNAME='unknow'
fi

Install_phpmyadmin()
{
	if [ -d $serverPath/phpmyadmin ];then
		exit 0
	fi

	mkdir -p ${serverPath}/source/phpmyadmin
	
	VER=$1

	# 只使用最新版本：latest/空/非法版本时自动探测官方最新稳定版
	if [ -z "$VER" ] || [ "$VER" = "latest" ];then
		VER=$(mw_ver_phpmyadmin 2>/dev/null)
	fi
	if [ -z "$VER" ];then
		echo "phpMyAdmin 官方版本探测失败，终止安装"
		exit 1
	fi
	mw_log 2>/dev/null && mw_log "安装 phpMyAdmin 版本: ${VER}" || echo "安装 phpMyAdmin 版本: ${VER}"

	FDIR=phpMyAdmin-${VER}-all-languages
	FILE=phpMyAdmin-${VER}-all-languages.tar.gz
	DOWNLOAD=https://files.phpmyadmin.net/phpMyAdmin/${VER}/$FILE
	# 备用镜像（官方源失败时轮换）
	MIRROR1=https://gh-proxy.com/https://files.phpmyadmin.net/phpMyAdmin/${VER}/$FILE
	MIRROR2=https://registry.npmmirror.com/-/binary/phpmyadmin/${VER}/$FILE

	if type mw_download >/dev/null 2>&1;then
		mw_download "$DOWNLOAD" "$serverPath/source/phpmyadmin/$FILE" 5000 gz "$MIRROR1" "$MIRROR2" || exit 1
	else
		if [ ! -f $serverPath/source/phpmyadmin/$FILE ];then
			wget --no-check-certificate -O $serverPath/source/phpmyadmin/$FILE $DOWNLOAD || exit 1
		fi
	fi

	if [ ! -d $serverPath/source/phpmyadmin/$FDIR ];then
		cd $serverPath/source/phpmyadmin  && tar zxvf $FILE
	fi
	
	mkdir -p ${serverPath}/phpmyadmin
	cp -r $serverPath/source/phpmyadmin/$FDIR $serverPath/phpmyadmin/
	cd $serverPath/phpmyadmin/ && mv $FDIR phpmyadmin
	rm -rf $serverPath/source/phpmyadmin/$FDIR

	echo "${1}" > ${serverPath}/phpmyadmin/version.pl
	cd ${rootPath} && python3 ${rootPath}/plugins/phpmyadmin/index.py start
	
	echo '安装完成'
}

Uninstall_phpmyadmin()
{
	cd ${rootPath} && python3 ${rootPath}/plugins/phpmyadmin/index.py stop
	
	rm -rf ${serverPath}/phpmyadmin
	echo '卸载完成'
}

action=$1
if [ "${1}" = 'install' ];then
	Install_phpmyadmin $2
else
	Uninstall_phpmyadmin $2
fi
