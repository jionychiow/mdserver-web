# coding:utf-8
# ---------------------------------------------------------------------------------
# MW-Linux面板 - CSRF 双提交 Cookie/Header 防护
# ---------------------------------------------------------------------------------
# 后端: 首次 GET 时下发 cookie csrf_token (httponly=False, JS 可读)
# 前端: $.ajaxSetup 全局读取 cookie 放入 X-CSRF-Token header
# 校验: POST/PUT/PATCH/DELETE 请求比较 cookie 与 header, 使用 secrets.compare_digest
# ---------------------------------------------------------------------------------

import secrets

from flask import request, make_response

# 前端全局拦截统一从 cookie 读 token 放 header, 这两个名字必须一致
COOKIE_NAME = 'csrf_token'
HEADER_NAME = 'X-CSRF-Token'

# Cookie 过期时间(秒), 滑动续期: 每次响应刷新, 闲置超过此时间才失效
CSRF_COOKIE_MAX_AGE = 1800  # 30 分钟(金融级)

# 服务端在 session 里保留最近 N 个 token, 容忍并发 AJAX 的轮换竞态。
# 批量上传时每个文件完成后会刷新目录列表并轮换 token，窗口太小会把仍在飞行的
# 请求所用 token 挤出去，导致后续上传 403，故放宽到 8。
CSRF_HISTORY_SIZE = 8

# 自动豁免的路径前缀 (GET/HEAD/OPTIONS 天然豁免, 这里处理 POST 豁免)
# 注意：文件上传是高危写入操作，绝不豁免 CSRF；前端 upload.js 已注入 X-CSRF-Token。
EXEMPT_PREFIXES = (
    '/static/', '/favicon.ico', '/code', '/login',
    '/quick_login/ticket', '/quick_login/entry',
    '/hook',
)

# 自动豁免的方法
SAFE_METHODS = {'GET', 'HEAD', 'OPTIONS', 'TRACE'}

# 不轮换 token 的路径（CSRF 校验照常，只是响应不生成新 token）。
# 文件上传是串行多请求；文件列表等只读接口会被高频调用。这些路径轮换 token
# 会让仍在飞行中的请求 header 与 cookie 不一致，造成批量上传随机 403。
NO_ROTATE_PATHS = frozenset({
    '/files/upload_file',
    '/files/upload_chunk',
    '/files/upload_segment',
    '/files/get_dir',          # 文件列表：每个文件上传完成后都会调用
    '/files/get_body',
    '/files/get_last_body',
    '/files/get_dir_size',
    '/files/check_exists_files',
    '/files/get_recycle_bin',
})


def is_exempt(path):
    """判断请求路径是否在 CSRF 豁免列表里"""
    if path is None:
        return True
    for prefix in EXEMPT_PREFIXES:
        if path.startswith(prefix):
            return True
    return False


def generate_token():
    """生成 32 字节 urlsafe token, 每次调用随机"""
    return secrets.token_urlsafe(32)


def get_valid_tokens():
    """从 session 获取最近的有效 token 列表(金融级: 服务端历史窗口)"""
    from flask import session
    try:
        tokens = session.get('_csrf_tokens', [])
        return tokens if isinstance(tokens, list) else []
    except Exception:
        return []


def push_token(token):
    """把新 token 加入 session 历史, 保留最近 N 个. 已在历史里则不写 session(性能优化)."""
    from flask import session
    try:
        tokens = get_valid_tokens()
        if token in tokens:
            return  # 已在历史里, 不写 session (GET 请求复用 token 时零开销)
        tokens.insert(0, token)
        session['_csrf_tokens'] = tokens[:CSRF_HISTORY_SIZE]
    except Exception:
        pass


def get_session_token():
    """获取会话级稳定 CSRF token；会话尚无则生成一次并写入历史窗口。

    设计要点（修复"随时出现 CSRF token 无效"的根因）：
      旧实现在 after_request 里对每次 POST/PUT/PATCH/DELETE 都生成一个全新 token
      并写回 cookie，而前端在请求发出时才从 cookie 读 token 放 header。面板首页/监控页
      会并发发很多请求，并发数一旦超过 CSRF_HISTORY_SIZE，先发出的请求 header 带着旧
      token，撞上已被后续响应轮换掉的 cookie，旧 token 被挤出历史窗口 -> 403。

    稳定 token 方案：整个登录会话只用一个 token，不随单个请求轮换，cookie 与 header
    永远一致，从根本上消除竞态。安全性不降低：
      - 双提交(cookie == header) + session 中 token 校验仍然生效；
      - SameSite=Lax + 自定义请求头本身即构成 CSRF 防护；
      - 登录/退出时 session.clear() 会清掉 token，下次访问自动生成新 token，
        仍具备会话固定(session fixation)防护。
    """
    from flask import session
    try:
        token = session.get('_csrf_token')
        if not token:
            token = generate_token()
            session['_csrf_token'] = token
        # 历史窗口至少包含当前 token，兼容仍在飞行中的旧请求兜底校验
        if token not in get_valid_tokens():
            push_token(token)
        return token
    except Exception:
        return ''


def set_csrf_cookie(response, token=None):
    """把 token 写入 cookie (httponly=False 让 JS 可读), 带 max_age 滑动续期"""
    if token is None:
        token = generate_token()
    # secure 交给 __init__.py before_request 根据 SSL 配置决定
    try:
        response.set_cookie(
            COOKIE_NAME, token,
            max_age=CSRF_COOKIE_MAX_AGE,
            httponly=False,       # 必须让 JS 能读, 才能放 header
            samesite='Lax',
            path='/',
        )
    except Exception:
        # 部分旧版 Werkzeug 参数不同, 降级
        response.set_cookie(COOKIE_NAME, token, max_age=CSRF_COOKIE_MAX_AGE, httponly=False)
    return token


def verify_csrf(request_obj=None):
    """金融级校验: 1) cookie == header  2) token 必须在服务端 session 历史里"""
    req = request_obj or request
    cookie_token = req.cookies.get(COOKIE_NAME, '')
    header_token = req.headers.get(HEADER_NAME, '')

    # 也兼容表单里直接带 csrf_token (老旧浏览器/表单直提场景)
    if header_token == '':
        header_token = req.form.get('csrf_token', '')

    if not cookie_token or not header_token:
        return False

    valid_tokens = get_valid_tokens()

    # 双提交: cookie == header
    try:
        same = secrets.compare_digest(cookie_token, header_token)
    except Exception:
        return False

    if not same:
        # 批量上传场景：上一个文件完成后刷新目录(POST)会轮换 cookie，
        # 但下一个文件的请求 header 已在飞行中带着旧 token。
        # 只要 header token 仍在服务端有效历史窗口内，就认为请求来自本会话，放行。
        # 这不会削弱防护：攻击者读不到 cookie，无法构造出历史中的 token 放 header。
        if not valid_tokens:
            return False
        for vt in valid_tokens:
            if secrets.compare_digest(header_token, vt):
                return True
        return False

    # cookie == header 时, token 还必须在服务端历史里 (防伪造 + 防重放)
    if not valid_tokens:
        # 首次请求 session 还没历史, 双提交模式兜底 (SameSite=Lax 已能挡跨站)
        return True
    for vt in valid_tokens:
        if secrets.compare_digest(cookie_token, vt):
            return True
    return False


def apply_csrf_before_request():
    """供 Flask before_request 调用:
       1. 对 SAFE_METHODS / exempt 路径直接放行, 首次请求顺便下发 cookie
       2. 对危险方法校验 cookie == header
       返回 None 表示放行, 返回 Response 表示拦截."""
    method = (request.method or 'GET').upper()
    path = request.path or '/'

    # 1. 安全方法直接放行 (顺便让 login 这种 GET 页自然拿到 cookie)
    if method in SAFE_METHODS:
        return None

    # 2. 豁免路径
    if is_exempt(path):
        return None

    # 3. API 调用豁免：仅当 App-Id/App-Secret 同时存在且长度合理时跳过 CSRF。
    #    真正的凭证校验在 panel_login_required 中完成（含 IP 白名单与常量时间比对）。
    #    跨站请求无法自定义请求头，这本身即构成 CSRF 防护。
    app_id = request.headers.get('App-Id', '')
    app_secret = request.headers.get('App-Secret', '')
    if app_id and len(app_secret) >= 16:
        return None

    # 4. 执行校验
    if verify_csrf():
        return None

    # 校验失败 -> 403 JSON, 附带当前稳定 token 供前端自愈重放(无需手动刷新)。
    # 用 get_session_token() 而非新生成, 保证响应体 token 与 after_request
    # 写入的 cookie 完全一致(同一个会话稳定 token), 前端同步后重放即可通过。
    import core.mw as mw
    from flask import make_response
    sync_token = get_session_token()
    resp = make_response(mw.returnJson(False, 'CSRF token 无效, 请刷新页面重试!',
                                       {'csrf_token': sync_token}), 403)
    resp.headers['Content-Type'] = 'application/json; charset=utf-8'
    return resp
