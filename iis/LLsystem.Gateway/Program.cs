using Yarp.ReverseProxy.Configuration;

var builder = WebApplication.CreateBuilder(args);

var backendUrl = Environment.GetEnvironmentVariable("LLSYSTEM_BACKEND_URL") ?? "http://127.0.0.1:8080";
var webUrl = Environment.GetEnvironmentVariable("LLSYSTEM_WEB_URL") ?? "http://127.0.0.1:3000";

var routes = new[]
{
    new RouteConfig
    {
        RouteId = "backend-api",
        ClusterId = "backend",
        Order = 1,
        Match = new RouteMatch { Path = "/api/v1/{**catch-all}" }
    },
    new RouteConfig
    {
        RouteId = "web",
        ClusterId = "web",
        Order = 100,
        Match = new RouteMatch { Path = "/{**catch-all}" }
    }
};

var clusters = new[]
{
    new ClusterConfig
    {
        ClusterId = "backend",
        Destinations = new Dictionary<string, DestinationConfig> { ["primary"] = new() { Address = backendUrl } }
    },
    new ClusterConfig
    {
        ClusterId = "web",
        Destinations = new Dictionary<string, DestinationConfig> { ["primary"] = new() { Address = webUrl } }
    }
};

builder.Services.AddReverseProxy().LoadFromMemory(routes, clusters);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 64 * 1024 * 1024);

var app = builder.Build();

app.MapGet("/gateway/health", () => Results.Json(new { status = "ok", backend = backendUrl, web = webUrl }));
app.MapReverseProxy();

app.Run();
