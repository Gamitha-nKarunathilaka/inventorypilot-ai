using Microsoft.EntityFrameworkCore;
using SmartInventory.Api.Data;
using SmartInventory.Api.Endpoints;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("Inventory")
    ?? throw new InvalidOperationException("Inventory connection string is missing.");

builder.Services.AddDbContext<InventoryContext>(options =>
    options.UseNpgsql(connectionString));

var app = builder.Build();

app.MapGet("/", () => "Smart Inventory API is running!");

app.MapCategoriesEndpoints();
app.MapProductsEndpoints();
app.MapStockMovementsEndpoints();

app.Run();