import AppKit
import Foundation
import WebKit
import UniformTypeIdentifiers
import Darwin

enum RuntimeEntry: String, Codable, CaseIterable { case lobby, rts, practice, gallery, rooms, arsenal, saves, settings }
enum ControlAction: String, Codable { case open, shutdown }
enum HostState: String, Codable { case starting, ready, lobby, error }

struct HostControl: Decodable {
    let sequence: Int64
    let action: ControlAction
    let entry: RuntimeEntry?
    static func decode(_ data: Data) throws -> HostControl {
        let value = try JSONDecoder().decode(HostControl.self, from: data)
        guard value.sequence > 0, value.action != .open || value.entry != nil else {
            throw HostError.message("原生宿主收到无效的启动请求。")
        }
        return value
    }
}
struct HostStatus: Encodable {
    let sequence: Int64; let state: HostState; let message: String?
    let hostPID: Int32; let windowNumber: Int?; let presentationID: String?
}
struct ServerReady: Decodable {
    let ok: Bool
    let origin: String?
    let controlToken: String?
    let instanceId: String?
    let version: String?
    let reason: String?
}
enum HostError: Error, LocalizedError {
    case message(String)
    var errorDescription: String? { if case let .message(message) = self { return message }; return nil }
}
struct HostConfiguration {
    let parentPID: pid_t
    let controlURL: URL
    let statusURL: URL
    var standalone: Bool { parentPID == 0 }
    static func parse(_ arguments: [String]) throws -> HostConfiguration {
        let arguments = [arguments.first ?? "WanxiangRTS"] + arguments.dropFirst().filter { !$0.hasPrefix("-psn_") }
        if arguments.count == 1 || arguments.dropFirst().first == "--standalone" {
            let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
                .appendingPathComponent("WanxiangTrial/Desktop", isDirectory: true)
            var status = folder.appendingPathComponent("standalone-status.json")
            if arguments.count != 1 && arguments.count != 2 {
                guard arguments.count == 4, arguments[2] == "--status-file", arguments[3].hasPrefix("/") else {
                    throw HostError.message("独立启动仅接受 --standalone 和可选的绝对状态文件路径。")
                }
                status = URL(fileURLWithPath: arguments[3])
            }
            return HostConfiguration(parentPID: 0, controlURL: status.deletingLastPathComponent().appendingPathComponent("unused-control.json"), statusURL: status)
        }
        var values: [String: String] = [:]
        let names: Set<String> = ["--parent-pid", "--control-file", "--status-file"]
        var i = 1
        while i < arguments.count {
            guard names.contains(arguments[i]), i + 1 < arguments.count, values[arguments[i]] == nil else {
                throw HostError.message("启动参数无效：需要父进程、控制文件和状态文件。")
            }
            values[arguments[i]] = arguments[i + 1]; i += 2
        }
        guard let pidText = values["--parent-pid"], let parent = Int32(pidText), parent > 1,
              let control = values["--control-file"], control.hasPrefix("/"),
              let status = values["--status-file"], status.hasPrefix("/"), control != status else {
            throw HostError.message("启动参数不完整，或控制文件路径不是绝对路径。")
        }
        return HostConfiguration(parentPID: parent, controlURL: URL(fileURLWithPath: control), statusURL: URL(fileURLWithPath: status))
    }
}

enum HostPolicy {
    static let version = "0.36"
    static let origin = URL(string: "http://127.0.0.1:19726")!
    static func sameOrigin(_ url: URL?) -> Bool {
        guard let url else { return false }
        return url.scheme?.lowercased() == "http" && url.host == "127.0.0.1" && url.port == 19726 && url.user == nil && url.password == nil
    }
    static func validReadyOrigin(_ text: String) -> URL? {
        guard let url = URL(string: text), sameOrigin(url), (url.path.isEmpty || url.path == "/"), url.query == nil, url.fragment == nil else { return nil }
        return url
    }
    static func downloadable(_ url: URL?) -> Bool {
        guard let url else { return false }
        if sameOrigin(url) { return true }
        return url.scheme == "blob" && sameOrigin(URL(string: String(url.absoluteString.dropFirst(5))))
    }
    static func downloadFilename(_ suggestion: String) -> String {
        let name = URL(fileURLWithPath: suggestion).lastPathComponent
        let isModel = name.lowercased().hasSuffix(".glb")
        let suffix = isModel ? ".glb" : ".json"
        guard name.lowercased().hasSuffix(suffix), name.count > suffix.count,
              name.rangeOfCharacter(from: .controlCharacters) == nil,
              !name.contains(":"), !name.contains("\\") else {
            return isModel ? "万象-兵种.glb" : "万象-军团-存档.json"
        }
        return name
    }
    static func injection(entry: RuntimeEntry, standalone: Bool = false) -> String {
        let payload: [String: Any] = ["entry": entry.rawValue, "version": version, "integration": 1, "standalone": standalone]
        let json = String(data: try! JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]), encoding: .utf8)!
        return "Object.defineProperty(window,'WanxiangDesktop',{value:Object.freeze(\(json)),writable:false,configurable:false});"
    }
    static func parentAlive(_ pid: pid_t) -> Bool { kill(pid, 0) == 0 || errno == EPERM }
}

@MainActor
final class WanxiangHost: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    private let configuration: HostConfiguration
    private let files = FileManager.default
    private var timer: Timer?
    private var sequence: Int64 = 0
    private var state: HostState = .lobby
    private var generation: UInt64 = 0
    private var pendingEntry: RuntimeEntry?
    private var currentEntry: RuntimeEntry?
    private var window: NSWindow?
    private var webView: WKWebView?
    private var loadingView: NSView?
    private var pageReady = false
    private var returnPending = false
    private var shuttingDown = false
    private var pageDeadline: TimeInterval?
    private var serverDeadline: TimeInterval?
    private var server: Process?
    private var serverLog: FileHandle?
    private var serverFolder: URL?
    private var readyURL: URL?
    private var serverOrigin: URL?
    private var controlToken: String?
    private var downloads: [ObjectIdentifier: WKDownload] = [:]
    private var startedServer = false
    private var presentationID: String?
    private var heroProcess: Process?
    private var restartingServer = false

    init(configuration: HostConfiguration) { self.configuration = configuration; super.init() }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(configuration.standalone ? .regular : .accessory)
        installMenus()
        publish(.lobby)
        timer = Timer.scheduledTimer(timeInterval: 0.2, target: self, selector: #selector(poll), userInfo: nil, repeats: true)
        if configuration.standalone { sequence = 1; open(.lobby) } else { poll() }
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if let heroProcess, heroProcess.isRunning { NSRunningApplication(processIdentifier: heroProcess.processIdentifier)?.activate(options: [.activateIgnoringOtherApps]); return false }
        showWindow(); return false
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if shuttingDown { return .terminateNow }
        requestReturn(); return .terminateCancel
    }
    func applicationWillTerminate(_ notification: Notification) {
        if let server, startedServer, server.isRunning { server.terminate() }
        try? serverLog?.close()
    }

    private func installMenus() {
        let main = NSMenu()
        let application = NSMenuItem(); main.addItem(application)
        let appMenu = NSMenu(); application.submenu = appMenu
        appMenu.addItem(withTitle: "关于万象军团", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        let back = appMenu.addItem(withTitle: configuration.standalone ? "退出万象试炼" : "返回万象试炼大厅", action: #selector(returnMenu), keyEquivalent: "q"); back.target = self
        let edit = NSMenuItem(); main.addItem(edit); let editMenu = NSMenu(title: "编辑"); edit.submenu = editMenu
        for (title, selector, key) in [("撤销", "undo:", "z"), ("剪切", "cut:", "x"), ("复制", "copy:", "c"), ("粘贴", "paste:", "v"), ("全选", "selectAll:", "a")] {
            editMenu.addItem(withTitle: title, action: Selector(selector), keyEquivalent: key)
        }
        let windowItem = NSMenuItem(); main.addItem(windowItem); let windows = NSMenu(title: "窗口"); windowItem.submenu = windows
        windows.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: configuration.standalone ? "保存并关闭游戏" : "关闭并返回大厅", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let fullscreen = windows.addItem(withTitle: "进入或退出全屏", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f"); fullscreen.keyEquivalentModifierMask = [.command, .control]
        NSApp.mainMenu = main; NSApp.windowsMenu = windows
    }
    @objc private func returnMenu() { requestReturn() }

    @objc private func poll() {
        guard !shuttingDown else { return }
        if !configuration.standalone && !HostPolicy.parentAlive(configuration.parentPID) { shutdown(); return }
        if !configuration.standalone, let data = try? Data(contentsOf: configuration.controlURL), data.count <= 16_384,
           let command = try? HostControl.decode(data), command.sequence > sequence {
            sequence = command.sequence
            if command.action == .shutdown { shutdown(); return }
            open(command.entry!)
        }
        let now = ProcessInfo.processInfo.systemUptime
        if serverDeadline != nil { readServerReady() }
        if let deadline = serverDeadline, now >= deadline { failOpen("内置服务器未能在 20 秒内启动，请返回大厅后重试。"); serverDeadline = nil }
        if let deadline = pageDeadline, now >= deadline {
            fputs("军团首帧超时：windowVisible=\(window?.isVisible ?? false), occlusionVisible=\(window?.occlusionState.contains(.visible) ?? false), appActive=\(NSApp.isActive)。\n", stderr)
            failOpen("万象军团页面启动超时，请返回大厅后重试。")
        }
    }
    private func publish(_ next: HostState, message: String? = nil) {
        state = next
        do {
            try files.createDirectory(at: configuration.statusURL.deletingLastPathComponent(), withIntermediateDirectories: true)
            let data = try JSONEncoder().encode(HostStatus(sequence: sequence, state: next, message: message, hostPID: getpid(), windowNumber: window?.windowNumber, presentationID: presentationID))
            try data.write(to: configuration.statusURL, options: [.atomic])
        } catch { fputs("无法写入万象军团状态文件。\n", stderr) }
    }
    private func open(_ entry: RuntimeEntry) {
        if pageReady, webView != nil {
            if currentEntry == entry { publish(.ready); showWindow(); return }
            pendingEntry = entry; requestReturn(); return
        }
        destroyPresentation(keepWindow: configuration.standalone)
        pendingEntry = entry
        publish(.starting, message: "正在启动万象军团…")
        if serverOrigin != nil, server?.isRunning == true { openPage(entry); return }
        if serverDeadline == nil { startServer() }
    }
    private func startServer() {
        if let server, server.isRunning {
            // A failed ready/version handshake may leave our own server alive.
            // Wait for its real termination before rebinding the fixed save origin.
            restartingServer = true; server.terminate(); return
        }
        guard let resources = Bundle.main.resourceURL else { failOpen("应用资源目录缺失，请重新解压完整应用。"); return }
        let node = resources.appendingPathComponent("runtime/node"), web = resources.appendingPathComponent("runtime/web"), script = web.appendingPathComponent("server/desktop.js")
        guard files.isExecutableFile(atPath: node.path), files.fileExists(atPath: script.path) else {
            failOpen("应用缺少内置运行环境，请重新下载完整的 macOS 安装包。"); return
        }
        do {
            let folder = configuration.statusURL.deletingLastPathComponent().appendingPathComponent(".wanxiang-rts-\(getpid())", isDirectory: true)
            try files.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            try files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: folder.path)
            serverFolder = folder; readyURL = folder.appendingPathComponent("server-ready.json")
            try? files.removeItem(at: readyURL!)
            let log = folder.appendingPathComponent("server.log"); files.createFile(atPath: log.path, contents: nil, attributes: [.posixPermissions: 0o600])
            try? serverLog?.close()
            serverLog = try FileHandle(forWritingTo: log)
            let process = Process(); process.executableURL = node; process.arguments = [script.path, "--ready-file", readyURL!.path, "--parent-pid", String(getpid())]; process.currentDirectoryURL = web
            process.environment = ["PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "HOME": NSHomeDirectory(), "TMPDIR": NSTemporaryDirectory(), "NODE_ENV": "production"]
            process.standardOutput = serverLog; process.standardError = serverLog
            process.terminationHandler = { [weak self] process in DispatchQueue.main.async { self?.serverExited(process) } }
            server = process; try process.run(); startedServer = true; serverDeadline = ProcessInfo.processInfo.systemUptime + 20
        } catch { failOpen("内置服务器启动失败：\(error.localizedDescription)") }
    }
    private func readServerReady() {
        guard let readyURL, let data = try? Data(contentsOf: readyURL), data.count < 16_384, let ready = try? JSONDecoder().decode(ServerReady.self, from: data) else { return }
        if !ready.ok { serverDeadline = nil; failOpen(ready.reason ?? "本地服务端口被占用，请关闭其他版本后重试。"); return }
        guard let text = ready.origin, let origin = HostPolicy.validReadyOrigin(text),
              let token = ready.controlToken, !token.isEmpty, token.count <= 512,
              let instance = ready.instanceId, !instance.isEmpty, ready.version == HostPolicy.version else {
            serverDeadline = nil; failOpen("内置服务器返回了无效的启动凭据。"); return
        }
        serverDeadline = nil; serverOrigin = origin; controlToken = token
        try? files.removeItem(at: readyURL) // The secret stays in native memory only.
        if let entry = pendingEntry, state == .starting { openPage(entry) }
    }
    private func serverExited(_ process: Process) {
        guard !shuttingDown, server === process else { return }
        if restartingServer {
            restartingServer = false; server = nil; serverDeadline = nil; serverOrigin = nil; controlToken = nil
            if state == .starting { startServer() }; return
        }
        if serverDeadline != nil { readServerReady() }
        serverDeadline = nil; serverOrigin = nil; controlToken = nil
        if state == .error { return }
        failOpen("内置服务器已退出（代码 \(process.terminationStatus)），请返回大厅后重试。")
    }

    private func openPage(_ entry: RuntimeEntry) {
        guard !shuttingDown, state == .starting, let origin = serverOrigin else { return }
        destroyPresentation(keepWindow: configuration.standalone)
        currentEntry = entry; pendingEntry = nil; generation &+= 1
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.userContentController.addUserScript(WKUserScript(source: HostPolicy.injection(entry: entry, standalone: configuration.standalone), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController.add(self, name: "wanxiang")
        let panel = makeWindow()
        let web = WKWebView(frame: NSRect(origin: .zero, size: panel.contentLayoutRect.size), configuration: config)
        web.navigationDelegate = self; web.uiDelegate = self; web.autoresizingMask = [.width, .height]
        let content = NSView(frame: web.frame); content.addSubview(web)
        let loading = NSView(frame: content.bounds); loading.autoresizingMask = [.width, .height]; loading.wantsLayer = true
        loading.layer?.backgroundColor = NSColor(calibratedRed: 0.035, green: 0.07, blue: 0.105, alpha: 1).cgColor
        let title = NSTextField(labelWithString: "万象军团"); title.font = .systemFont(ofSize: 28, weight: .semibold); title.textColor = NSColor(calibratedRed: 0.92, green: 0.79, blue: 0.50, alpha: 1)
        let detail = NSTextField(labelWithString: entry == .lobby ? "正在打开万象指挥大厅…" : "正在加载战场与作战单位…"); detail.font = .systemFont(ofSize: 15); detail.textColor = .lightGray
        let spinner = NSProgressIndicator(); spinner.style = .spinning; spinner.controlSize = .regular; spinner.startAnimation(nil)
        let labels = NSStackView(views: [title, detail, spinner]); labels.orientation = .vertical; labels.spacing = 18; labels.alignment = .centerX; labels.translatesAutoresizingMaskIntoConstraints = false
        loading.addSubview(labels); NSLayoutConstraint.activate([labels.centerXAnchor.constraint(equalTo: loading.centerXAnchor), labels.centerYAnchor.constraint(equalTo: loading.centerYAnchor)])
        content.addSubview(loading); loadingView = loading
        panel.contentView = content
        webView = web; presentationID = UUID().uuidString; pageReady = false; pageDeadline = ProcessInfo.processInfo.systemUptime + 20
        // WebKit suspends requestAnimationFrame in an unordered window. Show the
        // native loading cover first; the page reports ready after a visible frame.
        showWindow()
        web.load(URLRequest(url: origin))
    }
    private func makeWindow() -> NSWindow {
        if let window { return window }
        let panel = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 800), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        panel.title = "万象试炼 · 万象军团 v\(HostPolicy.version)"; panel.minSize = NSSize(width: 980, height: 650); panel.delegate = self
        panel.isReleasedWhenClosed = false; panel.tabbingMode = .disallowed; panel.collectionBehavior = [.fullScreenPrimary]; panel.center()
        window = panel; return panel
    }
    private func showWindow() {
        guard let window else { return }
        let presentationGeneration = generation
        NSApp.setActivationPolicy(.regular); window.makeKeyAndOrderFront(nil)
        // AppKit applies accessory/regular policy changes on the next run-loop
        // turn. Activating immediately can leave the new window behind Godot.
        DispatchQueue.main.async { [weak self, weak window] in
            guard let self, let window, !self.shuttingDown,
                  self.generation == presentationGeneration, self.window === window else { return }
            NSApp.activate(ignoringOtherApps: true); window.makeKeyAndOrderFront(nil)
        }
        if let icon = Bundle.main.url(forResource: "AppIcon", withExtension: "icns"), let image = NSImage(contentsOf: icon) { NSApp.applicationIconImage = image }
    }
    private func presentWebContent() {
        guard let window, let webView else { return }
        let size = window.contentLayoutRect.size
        loadingView?.removeFromSuperview(); loadingView = nil
        // Keep WKWebView as the final content view. Leaving it below a temporary
        // layer-backed cover can defer its first composite until a window resize.
        webView.removeFromSuperview()
        webView.frame = NSRect(origin: .zero, size: size)
        window.contentView = webView
        webView.needsLayout = true; webView.layoutSubtreeIfNeeded(); webView.needsDisplay = true
        window.makeFirstResponder(webView); window.displayIfNeeded()
    }
    private func failOpen(_ message: String) {
        pendingEntry = nil; destroyPresentation(keepWindow: configuration.standalone); publish(.error, message: message)
        if configuration.standalone { showFailure(message) }
    }
    private func showFailure(_ message: String) {
        let panel = makeWindow(), content = NSView(frame: NSRect(origin: .zero, size: makeWindow().contentLayoutRect.size))
        content.wantsLayer = true; content.layer?.backgroundColor = NSColor(calibratedRed: 0.035, green: 0.07, blue: 0.105, alpha: 1).cgColor
        let title = NSTextField(labelWithString: "暂时无法打开万象试炼"); title.font = .systemFont(ofSize: 25, weight: .semibold); title.textColor = .white
        let detail = NSTextField(wrappingLabelWithString: message); detail.font = .systemFont(ofSize: 16); detail.textColor = .lightGray; detail.alignment = .center
        detail.widthAnchor.constraint(lessThanOrEqualToConstant: 600).isActive = true
        let retry = NSButton(title: "重新加载大厅", target: self, action: #selector(retryStandalone)); retry.bezelStyle = .rounded
        let quit = NSButton(title: "退出游戏", target: self, action: #selector(returnMenu)); quit.bezelStyle = .rounded
        let actions = NSStackView(views: [retry, quit]); actions.orientation = .horizontal; actions.spacing = 16
        let labels = NSStackView(views: [title, detail, actions]); labels.orientation = .vertical; labels.spacing = 24; labels.alignment = .centerX; labels.translatesAutoresizingMaskIntoConstraints = false
        content.addSubview(labels); NSLayoutConstraint.activate([labels.centerXAnchor.constraint(equalTo: content.centerXAnchor), labels.centerYAnchor.constraint(equalTo: content.centerYAnchor)])
        panel.contentView = content; showWindow(); publish(.error, message: message)
    }
    @objc private func retryStandalone() { guard configuration.standalone, !shuttingDown else { return }; sequence += 1; open(.lobby) }
    private func destroyPresentation(keepWindow: Bool = false) {
        generation &+= 1; pageDeadline = nil; pageReady = false; returnPending = false
        loadingView?.removeFromSuperview(); loadingView = nil
        for download in downloads.values { download.delegate = nil; download.cancel { _ in } }
        downloads.removeAll()
        webView?.stopLoading(); webView?.configuration.userContentController.removeScriptMessageHandler(forName: "wanxiang")
        webView?.configuration.userContentController.removeAllUserScripts(); webView?.navigationDelegate = nil; webView?.uiDelegate = nil
        window?.contentView = nil
        if !keepWindow { window?.delegate = nil; window?.orderOut(nil); window?.close(); window = nil }
        webView = nil; presentationID = nil; currentEntry = nil
        if !configuration.standalone { NSApp.setActivationPolicy(.accessory) }
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool { requestReturn(); return false }
    private func requestReturn() {
        guard !shuttingDown, !returnPending else { return }
        if let heroProcess, heroProcess.isRunning {
            NSRunningApplication(processIdentifier: heroProcess.processIdentifier)?.activate(options: [.activateIgnoringOtherApps])
            return
        }
        guard let web = webView, pageReady else {
            if configuration.standalone { shutdown() }
            else if state == .starting { failOpen("启动已取消。") } else { publish(.lobby) }
            return
        }
        returnPending = true; let requestGeneration = generation
        web.callAsyncJavaScript("if(typeof window.wanxiangPrepareReturn!=='function') throw new Error('页面尚未完成初始化'); return await window.wanxiangPrepareReturn();", arguments: [:], in: nil, in: .page) { [weak self, weak web] result in
            guard let self, let web, self.webView === web, self.generation == requestGeneration, !self.shuttingDown else { return }
            switch result {
            case .success(let value):
                if (value as? Bool) == true { self.completeReturn() }
                else { self.returnFailed("战斗暂停或存档尚未完成，请处理页面提示后重试。") }
            case .failure:
                self.returnFailed("未能完成暂停、保存或离开房间。当前窗口已保留，请重试。")
            }
        }
    }
    private func returnFailed(_ message: String) {
        returnPending = false; pendingEntry = nil
        let alert = NSAlert(); alert.messageText = configuration.standalone ? "保存并退出未完成" : "返回大厅未完成"; alert.informativeText = message; alert.addButton(withTitle: "留在军团")
        if let window { alert.beginSheetModal(for: window) }
    }
    private func completeReturn() {
        guard webView != nil, !shuttingDown else { return }
        if configuration.standalone { shutdown(); return }
        let next = pendingEntry; pendingEntry = nil; destroyPresentation()
        if let next { open(next) } else { publish(.lobby) }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard !shuttingDown, message.name == "wanxiang", message.webView === webView,
              message.frameInfo.isMainFrame, HostPolicy.sameOrigin(message.frameInfo.request.url),
              let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "ready":
            guard state == .starting, !pageReady, !returnPending else { return }
            pageDeadline = nil; pageReady = true; presentWebContent()
            publish(.ready); showWindow()
        case "return":
            guard pageReady else { return }; completeReturn()
        case "enableLAN":
            guard pageReady, !returnPending, let requestID = body["requestId"] as? String, !requestID.isEmpty, requestID.count <= 128 else { return }
            enableLAN(requestID: requestID)
        case "heroAdventure":
            guard pageReady, !returnPending, let requestID = body["requestId"] as? String, !requestID.isEmpty, requestID.count <= 128 else { return }
            openHeroAdventure(requestID: requestID)
        case "route":
            // A route report is diagnostic only; pages stay in the same WKWebView.
            guard configuration.standalone, pageReady, let name = body["entry"] as? String, RuntimeEntry(rawValue: name) != nil else { return }
            publish(.ready, message: "route:" + name)
        default: break
        }
    }
    private func nativeResult(_ requestID: String, _ result: [String: Any]) {
        webView?.callAsyncJavaScript("if(typeof window.wanxiangNativeResult==='function') window.wanxiangNativeResult(requestId,result);", arguments: ["requestId": requestID, "result": result], in: nil, in: .page, completionHandler: nil)
    }
    private func openHeroAdventure(requestID: String) {
        guard configuration.standalone else { nativeResult(requestID, ["ok": false, "reason": "请从万象试炼大厅进入英雄冒险。"]); return }
        guard heroProcess == nil else { nativeResult(requestID, ["ok": false, "reason": "英雄冒险已经在运行。"]); return }
        guard let resources = Bundle.main.resourceURL,
              let adventure = Bundle(url: resources.appendingPathComponent("HeroAdventure/WanxiangHero.app")),
              let executable = adventure.executableURL, files.isExecutableFile(atPath: executable.path) else {
            nativeResult(requestID, ["ok": false, "reason": "此安装包缺少英雄冒险组件，请使用完整的万象试炼应用。"]); return
        }
        let process = Process(); process.executableURL = executable
        process.arguments = ["--", "--hero-adventure"]
        process.currentDirectoryURL = executable.deletingLastPathComponent()
        process.terminationHandler = { [weak self] process in DispatchQueue.main.async { self?.heroExited(process) } }
        do {
            try process.run(); heroProcess = process
            nativeResult(requestID, ["ok": true])
            // This is the one explicit legacy mode, never part of RTS navigation.
            // Retain both the main window and its WebView so returning restores them.
            window?.orderOut(nil)
        } catch { nativeResult(requestID, ["ok": false, "reason": "英雄冒险未能启动：\(error.localizedDescription)"]) }
    }
    private func heroExited(_ process: Process) {
        guard heroProcess === process else { return }; heroProcess = nil
        guard !shuttingDown else { return }
        showWindow(); publish(.ready)
        if process.terminationStatus != 0 {
            let alert = NSAlert(); alert.messageText = "英雄冒险已退出"; alert.informativeText = "已回到万象大厅。英雄冒险意外退出，已有区域存档保持不变。"
            if let window { alert.beginSheetModal(for: window) }
        }
    }
    private func enableLAN(requestID: String) {
        guard let origin = serverOrigin, let token = controlToken, let web = webView else { return }
        let requestGeneration = generation
        var request = URLRequest(url: origin.appendingPathComponent("api/desktop/lan")); request.httpMethod = "POST"; request.httpBody = Data("{}".utf8); request.timeoutInterval = 8
        request.setValue("application/json", forHTTPHeaderField: "Content-Type"); request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        URLSession.shared.dataTask(with: request) { [weak self, weak web] data, response, error in
            var result: [String: Any] = ["ok": false, "reason": "无法开启局域网服务，请检查网络后重试。"]
            if error == nil, let data, data.count <= 65_536, let decoded = try? JSONSerialization.jsonObject(with: data) as? [String: Any] { result = decoded }
            DispatchQueue.main.async {
                guard let self, let web, self.webView === web, self.generation == requestGeneration, !self.shuttingDown else { return }
                web.callAsyncJavaScript("if(typeof window.wanxiangNativeResult==='function') window.wanxiangNativeResult(requestId,result);", arguments: ["requestId": requestID, "result": result], in: nil, in: .page, completionHandler: nil)
            }
        }.resume()
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard self.webView === webView, !shuttingDown else { decisionHandler(.cancel); return }
        if navigationAction.shouldPerformDownload, HostPolicy.downloadable(navigationAction.request.url) { decisionHandler(.download); return }
        decisionHandler(HostPolicy.sameOrigin(navigationAction.request.url) ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard self.webView === webView, HostPolicy.downloadable(navigationResponse.response.url) else { decisionHandler(.cancel); return }
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard self.webView === webView, (error as NSError).code != NSURLErrorCancelled else { return }
        failOpen("无法加载内置军团页面：\(error.localizedDescription)")
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        guard self.webView === webView, !pageReady, (error as NSError).code != NSURLErrorCancelled else { return }
        failOpen("军团页面加载中断：\(error.localizedDescription)")
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard self.webView === webView else { return }; failOpen("军团渲染进程已退出，请返回大厅后读取最近存档。")
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { nil }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard self.webView === webView, frame.isMainFrame, HostPolicy.sameOrigin(frame.request.url), let window else { completionHandler(nil); return }
        let panel = NSOpenPanel(); panel.title = "导入军团存档"; panel.canChooseFiles = true; panel.canChooseDirectories = false; panel.allowsMultipleSelection = parameters.allowsMultipleSelection; panel.allowedContentTypes = [.json]
        panel.beginSheetModal(for: window) { response in completionHandler(response == .OK ? panel.urls : nil) }
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard self.webView === webView, frame.isMainFrame, HostPolicy.sameOrigin(frame.request.url), let window else { completionHandler(); return }
        let alert = NSAlert(); alert.messageText = "万象军团"; alert.informativeText = message; alert.beginSheetModal(for: window) { _ in completionHandler() }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard self.webView === webView, frame.isMainFrame, HostPolicy.sameOrigin(frame.request.url), let window else { completionHandler(false); return }
        let alert = NSAlert(); alert.messageText = "万象军团"; alert.informativeText = message; alert.addButton(withTitle: "确定"); alert.addButton(withTitle: "取消"); alert.beginSheetModal(for: window) { response in completionHandler(response == .alertFirstButtonReturn) }
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { retainDownload(download) }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { retainDownload(download) }
    private func retainDownload(_ download: WKDownload) { downloads[ObjectIdentifier(download)] = download; download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        guard let window else { completionHandler(nil); return }
        let name = HostPolicy.downloadFilename(suggestedFilename), isModel = name.lowercased().hasSuffix(".glb")
        let panel = NSSavePanel(); panel.title = isModel ? "导出兵种模型" : "导出军团存档"
        panel.allowedContentTypes = isModel ? [UTType(filenameExtension: "glb") ?? .data] : [.json]; panel.canCreateDirectories = true
        panel.nameFieldStringValue = name
        panel.beginSheetModal(for: window) { response in
            guard response == .OK, let destination = panel.url else { completionHandler(nil); return }
            do { if self.files.fileExists(atPath: destination.path) { try self.files.removeItem(at: destination) }; completionHandler(destination) }
            catch { completionHandler(nil) }
        }
    }
    func download(_ download: WKDownload, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, decisionHandler: @escaping (WKDownload.RedirectPolicy) -> Void) { decisionHandler(HostPolicy.sameOrigin(request.url) ? .allow : .cancel) }
    func downloadDidFinish(_ download: WKDownload) { downloads.removeValue(forKey: ObjectIdentifier(download)) }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) { downloads.removeValue(forKey: ObjectIdentifier(download)) }

    private func shutdown() {
        guard !shuttingDown else { return }; shuttingDown = true; pendingEntry = nil; timer?.invalidate(); timer = nil
        destroyPresentation()
        guard let server, startedServer, server.isRunning else { finishShutdown(); return }
        server.terminationHandler = nil; server.terminate()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            guard let self else { return }; if server.isRunning { kill(server.processIdentifier, SIGKILL) }; self.finishShutdown()
        }
    }
    private func finishShutdown() {
        try? serverLog?.close(); serverLog = nil
        if let serverFolder { try? files.removeItem(at: serverFolder) }
        NSApp.terminate(nil)
    }
}

#if !NATIVE_TESTS
@main
struct WanxiangLauncher {
    @MainActor static func main() {
        do {
            let configuration = try HostConfiguration.parse(CommandLine.arguments)
            let delegate = WanxiangHost(configuration: configuration)
            let app = NSApplication.shared; app.delegate = delegate
            withExtendedLifetime(delegate) { app.run() }
        } catch { fputs("万象军团启动失败：\(error.localizedDescription)\n", stderr); exit(2) }
    }
}
#endif
