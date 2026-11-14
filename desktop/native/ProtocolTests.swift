import Foundation

@main
struct ProtocolTests {
    static func main() throws {
        let configuration = try HostConfiguration.parse(["host", "--parent-pid", "42", "--control-file", "/tmp/control.json", "--status-file", "/tmp/status.json"])
        precondition(configuration.parentPID == 42 && !configuration.standalone)
        let standalone = try HostConfiguration.parse(["host"])
        precondition(standalone.standalone && standalone.statusURL.path.hasSuffix("WanxiangTrial/Desktop/standalone-status.json"))
        let launchServices = try HostConfiguration.parse(["host", "-psn_0_1234"]); precondition(launchServices.standalone)
        let fixture = try HostConfiguration.parse(["host", "--standalone", "--status-file", "/tmp/native-status.json"])
        precondition(fixture.standalone && fixture.statusURL.path == "/tmp/native-status.json")
        for args in [["host", "--standalone", "--parent-pid", "42"], ["host", "--standalone", "--status-file", "relative"], ["host", "--parent-pid", "1", "--control-file", "/tmp/a", "--status-file", "/tmp/b"], ["host", "--parent-pid", "42", "--control-file", "relative", "--status-file", "/tmp/b"]] {
            do { _ = try HostConfiguration.parse(args); fatalError("Invalid configuration accepted") } catch {}
        }
        let open = try HostControl.decode(Data("{\"sequence\":1789844677000000,\"action\":\"open\",\"entry\":\"rts\"}".utf8))
        precondition(open.sequence == 1_789_844_677_000_000 && open.entry == .rts)
        for json in ["{}", "{\"sequence\":0,\"action\":\"open\",\"entry\":\"rts\"}", "{\"sequence\":1,\"action\":\"open\"}", "{\"sequence\":1,\"action\":\"open\",\"entry\":\"../../bin/sh\"}"] {
            do { _ = try HostControl.decode(Data(json.utf8)); fatalError("Invalid control accepted") } catch {}
        }
        precondition(HostPolicy.sameOrigin(URL(string: "http://127.0.0.1:19726/route?entry=rts")))
        for text in ["https://127.0.0.1:19726/", "http://localhost:19726/", "http://127.0.0.1:19727/", "http://127.0.0.1:19726.evil.test/", "file:///tmp/a", "javascript:alert(1)", "http://user@127.0.0.1:19726/"] { precondition(!HostPolicy.sameOrigin(URL(string: text))) }
        precondition(HostPolicy.validReadyOrigin("http://127.0.0.1:19726/") != nil)
        precondition(HostPolicy.validReadyOrigin("http://127.0.0.1:19726/?secret=1") == nil)
        precondition(HostPolicy.downloadable(URL(string: "blob:http://127.0.0.1:19726/a")))
        precondition(!HostPolicy.downloadable(URL(string: "blob:http://evil.test/a")))
        precondition(HostPolicy.downloadFilename("万象军团-存档.json") == "万象军团-存档.json")
        precondition(HostPolicy.downloadFilename("tank.glb") == "tank.glb")
        precondition(HostPolicy.downloadFilename("tank.GLB") == "tank.GLB")
        precondition(HostPolicy.downloadFilename("../../outside/tank.glb") == "tank.glb")
        precondition(HostPolicy.downloadFilename("unsafe\\name.glb") == "万象-兵种.glb")
        precondition(HostPolicy.downloadFilename("bad\nname.json") == "万象-军团-存档.json")
        precondition(HostPolicy.downloadFilename("payload.sh") == "万象-军团-存档.json")
        precondition(RuntimeEntry.allCases.map(\.rawValue) == ["lobby", "rts", "practice", "gallery", "rooms", "arsenal", "saves", "settings"])
        precondition(HostPolicy.version == "0.36")
        for entry in RuntimeEntry.allCases {
            let command = try HostControl.decode(Data("{\"sequence\":2,\"action\":\"open\",\"entry\":\"\(entry.rawValue)\"}".utf8))
            precondition(command.entry == entry)
            let script = HostPolicy.injection(entry: entry); precondition(script.contains(entry.rawValue)); precondition(script.contains("0.36")); precondition(script.contains("\"standalone\":false")); precondition(!script.contains("controlToken")); precondition(!script.contains("instanceId"))
        }
        precondition(HostPolicy.injection(entry: .lobby, standalone: true).contains("\"standalone\":true"))
        print("Native protocol tests passed: standalone/controlled arguments, Int64 sequences, eight entries, origin boundaries, blob policy, JSON/GLB filename safety and private injection.")
    }
}
