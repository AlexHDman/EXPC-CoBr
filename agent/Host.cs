using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

// Edge accepts an executable without script arguments. A live turn may
// receive further bounded frames over the same authenticated native port.
internal static class Host
{
    private static byte[] Frame(BinaryReader input)
    {
        int size = input.ReadInt32();
        if (size < 2 || size > 262144) throw new IOException();
        var data = input.ReadBytes(size);
        if (data.Length != size) throw new EndOfStreamException();
        return data;
    }

    private const string Unpacked = "chrome-extension://noppdmjcbfdjdpdknbncmeaalagnhcaf/";
    public sealed class Registration
    {
        public string name { get; set; }
        public string path { get; set; }
        public string type { get; set; }
        public string[] allowed_origins { get; set; }
    }

    private static bool Approved(string caller)
    {
        if (caller == Unpacked) return true;
        if (!Regex.IsMatch(caller, @"\Achrome-extension://[a-p]{32}/\z")) return false;
        try {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string file = Path.Combine(root, @"..\.local\expc.codexbridge.json");
            if (new FileInfo(file).Length > 16384) return false;
            var entry = new JavaScriptSerializer().Deserialize<Registration>(File.ReadAllText(file));
            return entry.name == "expc.codexbridge" && entry.type == "stdio" &&
                String.Equals(entry.path, Path.Combine(root, "Host.exe"), StringComparison.OrdinalIgnoreCase) &&
                entry.allowed_origins.Length == 2 && entry.allowed_origins[0] == Unpacked &&
                entry.allowed_origins[1] == caller;
        } catch (Exception) { return false; }
    }

    private static int Main(string[] args)
    {
        if (args.Length == 0 || !Approved(args[0])) return 2;
        string origin = args[0];

        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string node = Path.Combine(Environment.GetFolderPath(
            Environment.SpecialFolder.ProgramFiles), @"nodejs\node.exe");
        var start = new ProcessStartInfo(node, "\""+Path.Combine(dir, "host.js")+"\" "+origin) {
            WorkingDirectory = dir, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true
        };
        start.EnvironmentVariables.Remove("NODE_OPTIONS");
        start.EnvironmentVariables.Remove("NODE_PATH");
        var input = new BinaryReader(Console.OpenStandardInput());
        byte[] data;
        try { data = Frame(input); } catch (IOException) { return 4; }
        using (var child = Process.Start(start))
        {
            var copy = child.StandardOutput.BaseStream.CopyToAsync(Console.OpenStandardOutput());
            var output = new BinaryWriter(child.StandardInput.BaseStream);
            output.Write(data.Length);
            output.Write(data);
            output.Flush();
            // Never wait for Edge to close stdin before forwarding a reply.
            var pump = new Thread(() => {
                try {
                    for (;;) {
                        var frame = Frame(input);
                        output.Write(frame.Length);
                        output.Write(frame);
                        output.Flush();
                    }
                } catch (IOException) {
                } catch (ObjectDisposedException) {
                } finally {
                    try { output.Close(); } catch (IOException) { }
                }
            });
            pump.IsBackground = true;
            pump.Start();
            if (!child.WaitForExit(210000)) { child.Kill(); return 3; }
            copy.Wait();
            return child.ExitCode;
        }
    }
}
