using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

internal static class Program
{
    [STAThread]
    static void Main()
    {
        using var mutex = new Mutex(true, @"Local\glowlyTelegram", out bool first);
        if (!first) { MessageBox.Show("Окно подключения уже открыто.", "glowly"); return; }
        ApplicationConfiguration.Initialize();
        Application.Run(new LinkWindow());
    }
}

internal sealed class LinkWindow : Form
{
    readonly string root = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, ".."));
    readonly string secret = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"glowly","bot.dat");
    readonly TextBox token = new() { UseSystemPasswordChar = true, PlaceholderText = "Токен нового бота от @BotFather" };
    readonly Button connect = new() { Text = "Подключить", FlatStyle = FlatStyle.Flat, ForeColor = Color.White, BackColor = Color.FromArgb(187,49,94) };
    readonly Label status = new() {Text = "Создайте отдельного бота. Введите его токен здесь. Ключ сохранится для вашей учётной записи Windows."};
    Process? server;
    string? link;
    bool failed;

    static void Open(string uri) => Process.Start(new ProcessStartInfo(uri){UseShellExecute=true});

    public LinkWindow()
    {
        Text = "glowly · Подключение бота";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Font = new Font("Segoe UI", 10);
        BackColor = Color.FromArgb(255,245,247);
        ForeColor = Color.FromArgb(67,40,57);
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96,96);
        ClientSize = new Size(460, 425);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        var title = new Label {Text="glowly", Font=new Font("Georgia",24,FontStyle.Bold|FontStyle.Italic)};
        title.SetBounds(24,16,410,46);
        var botfather = new LinkLabel {Text="Открыть @BotFather", LinkColor=connect.BackColor};
        botfather.SetBounds(26,68,400,24);
        botfather.LinkClicked += (_,_)=>Open("https://t.me/BotFather");
        var hint = new Label {Text="Отправьте /newbot, затем имя glowly и свободный username, который заканчивается на bot."};
        hint.SetBounds(26,99,410,52);
        token.SetBounds(26,161,408,32);
        connect.SetBounds(26,204,408,44);
        status.SetBounds(26,263,408,77);
        var details = new Label{Text="Личный тест через Tunnelmole. Пока окно открыто, ПК обслуживает календарь и напоминания. Для работы в фоне сверните это окно.", ForeColor=Color.FromArgb(119,87,104)};
        details.SetBounds(26,340,408,80);
        Controls.AddRange([title,botfather,hint,token,connect,status,details]);
        AcceptButton=connect;
        if(File.Exists(secret))try{
            token.Text=Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(secret),null,DataProtectionScope.CurrentUser));
        }catch{status.Text="Введите токен заново.";}
        connect.Click += (_,_)=>Start();
        FormClosing += (_,_)=>{
            if(server is {HasExited:false}){
                try {server.StandardInput.WriteLine("stop");}catch{}
            }
        };
    }

    void Start()
    {
        if(link!=null){
            var target=new Uri(link);
            Open("tg://resolve?domain="+target.AbsolutePath.TrimStart('/')+target.Query.Replace('?','&'));
            return;
        }
        string key=token.Text.Trim();
        if(!Regex.IsMatch(key,@"^\d+:[a-zA-Z0-9_-]{25,}$")){
            status.Text="Вставьте токен целиком, включая цифры перед двоеточием.";return;
        }
        try{
            var info=new ProcessStartInfo("node.exe","--import tsx server/telegram.ts"){
                UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=root,
                RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
            };
            var api=new Uri("https://api.telegram.org");
            var proxy=System.Net.Http.HttpClient.DefaultProxy.GetProxy(api);
            if(proxy is { IsLoopback:true,Scheme:"http" }) info.Environment["TELEGRAM_PROXY"]=proxy.GetLeftPart(UriPartial.Authority);
            server=new Process{StartInfo=info,EnableRaisingEvents=true};
            failed=false;
            server.OutputDataReceived+=(_,e)=>{if(e.Data!=null && !IsDisposed) BeginInvoke(()=>UpdateStatus(e.Data));};
            server.Exited+=(_,_)=>{if(!IsDisposed) BeginInvoke(()=>{
                if(!failed)status.Text="Соединение закрыто. Подключитесь снова.";
                token.Enabled=connect.Enabled=true;connect.Text="Подключить";link=null;
            });};
            server.Start();server.BeginOutputReadLine();server.BeginErrorReadLine();
            server.StandardInput.WriteLine(key);
            token.Enabled=connect.Enabled=false;
            status.Text="Проверяем токен и HTTPS-адрес…";
        }catch{status.Text="Не удалось запустить сервер. Проверьте Node.js и папку проекта.";}
    }

    void UpdateStatus(string message)
    {
        if(Regex.IsMatch(message,@"^READY https://t\.me/\w+(\?start=[\w-]+)?$")){
            link=message[6..];connect.Enabled=true;connect.Text="Открыть бота в Telegram";
            status.Text="Нажмите «Открыть бота в Telegram», затем «Старт». В чате появится кнопка календаря.";
            try {
                Directory.CreateDirectory(Path.GetDirectoryName(secret)!);
                File.WriteAllBytes(secret,ProtectedData.Protect(Encoding.UTF8.GetBytes(token.Text.Trim()),null,DataProtectionScope.CurrentUser));
            }catch{status.Text+=" Ключ не сохранён.";}
        }else if(message=="PAIRED"){
            link=link?.Split('?')[0];status.Text="Аккаунт привязан. Календарь доступен в меню бота.";
        }else if(message.StartsWith("ERROR ")){
            failed=true;
            status.Text=message[6..] switch {
                "TOKEN"=>"Telegram отклонил токен. Проверьте, что он скопирован полностью.",
                "AUTH"=>"Не удалось подключиться к Telegram. Проверьте сеть и системный прокси.",
                "WEBHOOK"=>"Проверьте доступность API и используйте отдельного бота без webhook.",
                "TUNNEL"=>"Временный адрес недоступен. Повторите подключение.",
                _=>"Сервер не запустился. Проверьте сборку и подключение к сети."
            };
        }
    }
}
