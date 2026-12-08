using Microsoft.EntityFrameworkCore;
using SmartInventory.Api.Data;
using SmartInventory.Api.Endpoints;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("Inventory")
    ?? throw new InvalidOperationException("Inventory connection string is missing.");

builder.Services.AddDbContext<InventoryContext>(options =>
    options.UseNpgsql(connectionString));

var frontendOrigin = builder.Configuration["FRONTEND_ORIGIN"] ?? "http://localhost:5173";
builder.Services.AddCors(options =>
    options.AddPolicy("Frontend", policy => policy
        .WithOrigins(frontendOrigin.TrimEnd('/'))
        .AllowAnyHeader()
        .AllowAnyMethod()));

var app = builder.Build();
app.UseCors("Frontend");

app.MapGet("/", () => "Smart Inventory API is running!");

app.MapCategoriesEndpoints();
app.MapProductsEndpoints();
app.MapStockMovementsEndpoints();

app.Run();