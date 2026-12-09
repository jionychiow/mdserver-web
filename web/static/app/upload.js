function MyAjax() {
	this.serverdata = this.erromsg = this.timeout = this.stop = this.xmlhttp = !1, this.transit = !0
}
MyAjax.prototype.handle = function(d, f) {
	if(4 == d.readyState) {
		if(this.stop === !0) {
			return
		}
		if(this.transit = !0, f.timeout && f.async && (clearTimeout(this.timeout), this.timeout = !1), 200 == d.status) {
			var e = this.serverdata = d.responseText.replace(/(^\s*)|(\s*$)/g, "");
			"function" == typeof f.success && f.success(e)
		} else {
			// 把完整 xhr 交给调用方，才能看到状态码、状态文字与后端返回的错误原因
			this.erromsg = d.status, "function" == typeof f.error && f.error(d)
		}
	} else {
		if(0 == d.readyState) {
			if(this.stop === !0) {
				return
			}
			f.timeout && f.async && (clearTimeout(this.timeout), this.timeout = !1), this.erromsg = d.readyState, this.transit = !0, "function" == typeof f.error && f.error(d)
		}
	}
}, MyAjax.prototype.out = function(b) {
	this.transit = !0, this.erromsg = 504, this.stop = !0, "function" == typeof b.error && b.error(504)
}, MyAjax.prototype.carry = function(j) {
	var i, h, g, l;
	if(j.lock && !this.transit) {
		return !1
	}
	this.transit = !1, this.stop = this.erromsg = !1, i = window.XMLHttpRequest ? new XMLHttpRequest : new ActiveXObject("Microsoft.XMLHTTP"), j.type = j.type.toUpperCase(), h = function() {}, "string" == typeof j.data ? (j.data = j.data.replace(/(^\s*)|(\s*$)/g, ""), h = function() {
		i.setRequestHeader("Content-Type", "application/x-www-form-urlencoded")
	}) : "[object FormData]" !== Object.prototype.toString.call(j.data) ? (j.data = "", h = function() {
		i.setRequestHeader("Content-Type", "application/x-www-form-urlencoded")
	}) : ("function" == typeof j.progress && i.upload.addEventListener("progress", j.progress, !1), j.type = "POST"), g = "" == j.data ? [null, ""] : [j.data, "?" + j.data], l = this, "function" == typeof j.complete && j.complete(), j.timeout && j.async && (this.timeout = setTimeout(function() {
		l.out(j)
	}, j.timeout)), j.async === !0 && (i.onreadystatechange = function() {
		l.handle(i, j)
	});
	try {
		switch(j.type) {
			case "POST":
				i.open("POST", j.url, j.async), h(),i.setRequestHeader("X-CSRF-Token",(document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/)||[])[1]||"");
				break;
			default:
				i.open("GET", j.url + g[1], j.async), j.cache === !0 || i.setRequestHeader("If-Modified-Since", "0")
		}
	} catch(k) {
		return this.erromsg = 505, j.timeout && j.async && (clearTimeout(this.timeout), this.timeout = !1), this.transit = !0, "function" == typeof j.error && j.error(505), void 0
	}
	i.send(g[0]), j.async === !1 && l.handle(i, j)
};

// 大文件分片上传：每片 8MB，失败自动重试，服务端按 offset 断点续传。
// 解决 360MB 模型文件一次性 POST 时的超时、断流、代理/网关体积限制。
function uploadChunked(file, path, name, onProgress, onSuccess, onError) {
	var CHUNK = 8 * 1024 * 1024;
	var MAX_RETRY = 3;
	var offset = 0, retry = 0, stopped = false;

	function fail(msg) {
		if (!stopped) { stopped = true; onError(msg); }
	}
	function done() {
		if (!stopped) { stopped = true; onSuccess(); }
	}
	function sendNext() {
		if (stopped) return;
		if (offset >= file.size) { done(); return; }
		var end = Math.min(offset + CHUNK, file.size);
		var blob = file.slice(offset, end);
		var xhr = new XMLHttpRequest();
		xhr.open('POST', '/files/upload_chunk?path=' + encodeURIComponent(path)
			+ '&name=' + encodeURIComponent(name)
			+ '&size=' + file.size + '&offset=' + offset, true);
		// 大文件可能上传很久，每片重新读取 cookie，避免 token 过期后 403
		xhr.setRequestHeader('X-CSRF-Token', (document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/)||[])[1]||'');
		xhr.setRequestHeader('Content-Type', 'application/octet-stream');
		xhr.timeout = 300000;
		xhr.upload.onprogress = function(e) {
			if (e.lengthComputable) {
				onProgress(Math.min(99, Math.floor((offset + e.loaded) / file.size * 100)));
			}
		};
		xhr.onload = function() {
			var ret = null;
			try { ret = JSON.parse(xhr.responseText); } catch (_) {}
			if (xhr.status === 200 && ret && ret.status === true) {
				retry = 0;
				var d = ret.data || {};
				if (typeof d.offset === 'number' && d.offset !== offset) {
					// 服务端已有更多/更少数据，按服务端实际偏移继续，避免重复或错位
					offset = d.offset;
					sendNext();
					return;
				}
				offset = (typeof d.offset === 'number') ? d.offset : end;
				onProgress(d.complete ? 100 : Math.floor(offset / file.size * 100));
				if (d.complete) done(); else sendNext();
				return;
			}
			var msg = (ret && ret.msg) ? ret.msg : ('HTTP ' + xhr.status + ' ' + (xhr.statusText || ''));
			retry++;
			if (retry > MAX_RETRY) { fail('上传失败:' + msg); return; }
			setTimeout(sendNext, 1000 * retry);
		};
		function retryEvent(reason) {
			retry++;
			if (retry > MAX_RETRY) {
				fail('上传失败:' + reason + '(HTTP ' + xhr.status + ')');
				return;
			}
			setTimeout(sendNext, 1000 * retry);
		}
		xhr.onerror = function() { retryEvent('连接中断'); };
		xhr.ontimeout = function() { retryEvent('分片超时'); };
		xhr.onabort = function() { retryEvent('请求被取消'); };
		try { xhr.send(blob); } catch (e) { retryEvent(e.message || String(e)); }
	}
	sendNext();
}

function uploadStart(d) {
	var a = function(e) {
		this.uptype = e.UpType;
		this.url = e.url;
		this.oldurl = e.url;
		this.filessize = e.FilesSize, this.MaxUpNum = e.MaxUpNum, this.str = new MyAjax();
		this.file_input = document.getElementById("file_input");
		this.opt = document.getElementById("opt");
		this.up = document.getElementById("up");
		this.up_box = document.getElementById("up_box");
		this.filesalllength = this.FilesArrayLength = this.up_box_li = FileProgress = 0;
		this.FilesArray = new Array();
		this.num = 0
	};
	a.prototype = {
		SelectFile: function() {
			if(this.FilesArrayLength === 0) {
				this.up_box.innerHTML = "";
				this.un()
			}
			var h = this.file_input.files,
				e, g, f = h.length;
			if(this.filesalllength + f > this.MaxUpNum) {
				f = this.MaxUpNum - this.filesalllength;
				layer.msg(lan.get('update_num',[this.MaxUpNum]), {
					icon: 5
				})
			}
			for(var j = 0; j < f; j++) {
				e = h[j];
				g = e.name.split(".");
				g = Object.prototype.toString.call(g) === "[object Array]" ? g[g.length - 1] : "";
				if(d) {
					if(g != "sql" && g != "zip" && g != "gz" && g != "tgz") {
						layer.msg(lan.upload.file_type_err, {
							icon: 5
						});
						return
					}
				}
				if(!e) {
					this.up_box.insertAdjacentHTML("beforeEnd", "<li>" + e.name + "<em style='color: red;'>"+lan.upload.file_err+"</em></li>")
				} else {
					if(this.uptype.length > 0 && this.uptype.indexOf(g.toLowerCase()) === -1) {
						this.up_box.insertAdjacentHTML("beforeEnd", "<li>" + e.name + "<em style='color: red;'>"+lan.upload.file_type_err+"</em></li>")
					} else {
						if(e.size <= 0) {
							this.up_box.insertAdjacentHTML("beforeEnd", "<li>" + e.name + "<em style='color: red;'>"+lan.upload.file_err_empty+"</em></li>")
						} else {
							this.up_box.insertAdjacentHTML("beforeEnd", "<li><span class='filename'>" + e.name + "</span><span class='filesize'>" + (toSize(e.size)) + "</span><em>"+lan.upload.up_sleep+"</em></li>");
							this.FilesArray.push([e, (this.filesalllength - 1 < 0 ? 0 : this.filesalllength) + j])
						}
					}
				}
			}
			this.filesalllength += f;
			this.FilesArrayLength = this.FilesArray.length
		},
		read: function() {
			if(this.filesalllength == 0) {
				layer.msg(lan.upload.select_file, {
					icon: 5
				});
				return
			}
			this.url = this.oldurl + "&codeing=" + document.getElementById("fileCodeing").value;
			if(this.FilesArrayLength > 0) {
				this.opt.disabled = true;
				this.up.disabled = true;
				this.file_input.disabled = true;
				this.up_box_li = this.up_box.getElementsByTagName("li");
				this.ready(this.FilesArray, 0, this.FilesArrayLength - 1)
			} else {
				layer.msg(an.upload.select_empty, {
					icon: 5
				})
			}
		},
		un: function() {
			this.opt.disabled = this.up.disabled = this.file_input.disabled;
			this.filesalllength = this.FilesArrayLength = this.up_box_li = 0;
			this.FilesArray = new Array()
		},
		ready: function(i, f, h) {
			if(f > h) {
				this.un();
				return
			}
			try {
				var g = new FormData();
				g.append("zunfile", i[f][0])
			} catch(e) {
				this.opt.disabled = true;
				this.up.disabled = true;
				this.file_input.disabled = true;
				layer.msg(lan.upload.ie_err, {
					icon: 5
				})
			}
			if(i.length > 1) {
				$("#totalProgress").html("<p>"+lan.upload.up_the+ this.num + "/" + i.length + "</p><progress value='" + this.num + "' max='" + i.length + "' ></progress>");
				$(".cancel").css("visibility", "hidden")
			}
			this.send(g, i, f, h)
		},
		SetTxt: function(f, g, h) {
			var e = this.up_box_li[f].getElementsByTagName("em")[0];
			e.style.color = h;
			e.innerHTML = g
		},
		send: function(f, i, e, g) {
			if(!this.up_box_li[e].getElementsByTagName("em")[0]) {
				this.ready(i, e + 1, g);
				this.num++;
				return
			}
			var h = this;
			this.FileProgress = 0;
			// 统一推进：成功或失败都要计数，否则任一文件失败会让"开始上传"按钮永久禁用
			var step = function() {
				h.num++;
				if(i.length > 1) {
					var k = (h.num == i.length) ? '上传完成': '已上传';
					$("#totalProgress").html("<p>" + k + h.num + "/" + i.length + "</p><progress value='" + h.num + "' max='" + i.length + "' ></progress>")
				}
				if(h.num == i.length) {
					c.opt.disabled = false;
					c.up.disabled = false;
					c.file_input.disabled = false;
					h.num = 0;
					// 只在整批上传完成后刷新一次目录列表。
					// 原来每个文件完成都调 getFiles()(POST /files/get_dir)，
					// 会轮换 CSRF token，和下一个已在飞行的上传请求产生竞态，
					// 导致"文件一多就报 CSRF token 无效"。
					if(!d) {
						getFiles(getCookie("open_dir_path"));
					} else{
						d();
					}
				}
			};
			var finishOk = function(msg) {
				h.SetTxt(i[e][1], msg || '已上传成功', "#005100");
				h.str.serverdata = false;
				h.ready(i, e + 1, g);
				step();
			};
			var finishFail = function(msg) {
				h.SetTxt(i[e][1], msg, "red");
				h.str.serverdata = false;
				h.ready(i, e + 1, g);
				step();
			};

			// 超过 5MB 走分片上传，避免大模型文件单请求超时/断流
			var oneFile = i[e][0];
			if (oneFile && oneFile.size > 5 * 1024 * 1024) {
				var uploadPath = document.getElementById('input-val').value;
				h.SetTxt(i[e][1], '上传进度:0%', "#005100");
				uploadChunked(oneFile, uploadPath, oneFile.name,
					function(pct) {
						h.SetTxt(i[e][1], '上传进度:' + pct + '%', "#005100");
					},
					function() { finishOk('已上传成功'); },
					function(msg) { finishFail(msg); }
				);
				return;
			}

			this.str.carry({
				url: this.url,
				data: f,
				type: "get",
				timeout: 86400000,
				async: true,
				lock: true,
				complete: false,
				progress: function(j) {
					h.FileProgress = Math.floor(j.loaded / j.total * 100) + "%";
					if(h.FileProgress == "100%") {
						h.FileProgress = '正在保存..';
					}
					h.SetTxt(i[e][1], '上传进度:' + h.FileProgress, "#005100")
				},
				success: function(j) {
					h.str.serverdata = false;
					// 后端业务失败仍返回 HTTP 200 + status=false，必须解析后判定，
					// 否则会误报"已上传成功"（目录非法、文件名非法、保存异常等）
					var ret = null;
					try { ret = JSON.parse(j); } catch (_) {}
					if (ret && ret.status === false) {
						finishFail('上传失败:' + (ret.msg || '未知错误'));
						return
					}
					var saved = (ret && ret.data && ret.data.path) ? (' -> ' + ret.data.path) : '';
					finishOk('已上传成功' + saved);
				},
				error: function(j) {
					// 显示 HTTP 状态码与后端返回原因，便于定位 413/403/500 等真实错误
					var code = (j && j.status !== undefined) ? j.status : j;
					var detail = '';
					if (j && j.responseText) {
						try {
							var r = JSON.parse(j.responseText);
							detail = r.msg ? (':' + r.msg) : '';
						} catch (_) {
							detail = j.statusText ? (':' + j.statusText) : '';
						}
					} else if (j && j.statusText) {
						detail = ':' + j.statusText;
					}
					if (code === 0) detail = ':连接被中断，请重试';
					finishFail(lan.upload.up_err + '(HTTP ' + code + ')' + detail);
				},
				cache: false
			})
		}
	};
	try {
		var c = new a({
			UpType: new Array(),
			FilesSize: 5242880000,
			MaxUpNum: 100,
			url: "/files/upload_file?path=" + encodeURIComponent(document.getElementById("input-val").value)
		});
		c.opt.addEventListener("click", function() {
			c.file_input.click()
		}, false);
		c.up.addEventListener("click", function() {
			c.read();
		}, false);
		c.file_input.addEventListener("change", function() {
			c.SelectFile();
		}, false)
	} catch(b) {
		c.opt.disabled = true;
		c.up.disabled = true;
		c.file_input.disabled = true;
		layer.msg('抱歉,IE 6/7/8 不支持请更换浏览器再上传', {icon: 5});
	}
};