using System;
using System.Diagnostics;
using System.IO;
using System.Threading;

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

    private static int Main(string[] args)
    {
        const string origin = "chrome-extension://noppdmjcbfdjdpdknbncmeaalagnhcaf/";
        if (args.Length == 0 || !String.Equals(args[0], origin, StringComparison.Ordinal))
            return 2;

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
