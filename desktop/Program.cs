using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Net.Http;
using System.Text.RegularExpressions;

internal static class Program
{
    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new CalendarWindow());
    }
}

internal sealed class CalendarWindow : Form
{
    static readonly string Root = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, ".."));
    static readonly HttpClient Http = new(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false })
        { Timeout = TimeSpan.FromSeconds(8) };
    readonly WebView2 web = new() { Dock = DockStyle.Fill };
    readonly Label welcome = new() {
        Text = "glowly", Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
        Font = new Font("Georgia", 36, FontStyle.Italic | FontStyle.Bold),
        ForeColor = Color.FromArgb(198,56,102)
    };

    public CalendarWindow()
    {
        Text = "glowly · Открываем календарь";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(255,245,247);
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(380,520);
        ClientSize = new Size(1140,840);
        Controls.Add(welcome);
        Controls.Add(web);
        web.DefaultBackgroundColor = BackColor;
        web.CreationProperties = new CoreWebView2CreationProperties {
            UserDataFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "glowly", "WebView")
        };
    }

    static Uri Address()
    {
        string port = Environment.GetEnvironmentVariable("PORT") ?? "3080";
        string config = Path.Combine(Root, ".env");
        if (File.Exists(config))
        {
            var match = Regex.Match(File.ReadAllText(config), @"(?m)^\s*PORT\s*=\s*(\d+)");
            if (match.Success) port = match.Groups[1].Value;
        }
        return new Uri("http://127.0.0.1:" + int.Parse(port) + "/");
    }

    static async Task<bool> IsReady(Uri address)
    {
        try
        {
            using var response = await Http.GetAsync(address);
            if (response.IsSuccessStatusCode &&
                (await response.Content.ReadAsStringAsync()).Contains("/glowly.svg")) return true;
            throw new InvalidOperationException("Порт уже занят другим приложением.");
        }
        catch (HttpRequestException ex) when (ex.InnerException is System.Net.Sockets.SocketException { SocketErrorCode: System.Net.Sockets.SocketError.ConnectionRefused })
        {
            return false;
        }
    }

    static async Task StartServer(Uri address)
    {
        if (await IsReady(address)) return;
        if (!File.Exists(Path.Combine(Root, "dist", "index.html")))
            throw new InvalidOperationException("Не найдена сборка приложения. Запустите start.cmd в папке проекта.");
        using var child = Process.Start(new ProcessStartInfo {
            FileName = "node.exe", WorkingDirectory = Root, Arguments = "--import tsx server/main.ts",
            UseShellExecute = false, CreateNoWindow = true
        }) ?? throw new InvalidOperationException("Не удалось запустить Node.js.");
        for (int i = 0; i < 80; i++)
        {
            await Task.Delay(250);
            if (await IsReady(address)) return;
            if (child.HasExited) break;
        }
        throw new InvalidOperationException("Сервер не отвечает. Запустите start.cmd в папке проекта для диагностики.");
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        var bounds = Screen.FromControl(this).WorkingArea;
        Size = new Size(Math.Min(Width, bounds.Width - 32), Math.Min(Height, bounds.Height - 32));
        CenterToScreen();
        try
        {
            var address = Address();
            using var gate = new Semaphore(1,1,@"Local\glowly-start");
            if (!await Task.Run(() => gate.WaitOne(TimeSpan.FromSeconds(30))))
                throw new TimeoutException("Запуск занял слишком много времени.");
            try { await StartServer(address); }
            finally { gate.Release(); }
            if (IsDisposed) return;
            await web.EnsureCoreWebView2Async();
            web.CoreWebView2.Settings.IsStatusBarEnabled = false;
            web.CoreWebView2.Settings.IsZoomControlEnabled = true;
            web.CoreWebView2.NewWindowRequested += (_, ev) => ev.Handled = true;
            web.CoreWebView2.NavigationStarting += (_, ev) =>
                ev.Cancel = !address.IsBaseOf(new Uri(ev.Uri));
            web.CoreWebView2.NavigationCompleted += (_, ev) => {
                if (ev.IsSuccess) {
                    Text = web.CoreWebView2.DocumentTitle;
                    welcome.Hide();
                }
                else welcome.Text = "Не удалось открыть календарь";
            };
            web.Source = address;
        }
        catch (Exception ex)
        {
            if (IsDisposed) return;
            MessageBox.Show(this, ex.Message, "glowly", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }
}
