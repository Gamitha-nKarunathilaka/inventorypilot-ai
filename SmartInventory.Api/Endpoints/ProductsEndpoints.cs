using System.Globalization;
using Microsoft.EntityFrameworkCore;
using SmartInventory.Api.Data;
using SmartInventory.Api.Dtos;
using SmartInventory.Api.Models;
using Npgsql;

namespace SmartInventory.Api.Endpoints;

public static class ProductsEndpoints
{
    public static void MapProductsEndpoints(this WebApplication app)
    {
        // GET /products
        app.MapGet("/products", async (InventoryContext dbContext) =>
        {
            var products = await dbContext.Products
                .OrderBy(product => product.Name)
                .Select(product => new ProductSummaryDto(
                    product.Id,
                    product.Name,
                    product.Sku,
                    product.Category!.Name,
                    product.Price,
                    product.Quantity,
                    product.ReorderLevel
                ))
                .ToListAsync();

            return Results.Ok(products);
        });
        // GET /products/{id}
        app.MapGet("/products/{id:int}", async (
            int id,
            InventoryContext dbContext) =>
        {
            var product = await dbContext.Products.FindAsync(id);

            if (product is null)
            {
                return Results.NotFound();
            }

            ProductDetailsDto response = new(
                product.Id,
                product.Name,
                product.Sku,
                product.CategoryId,
                product.Price,
                product.Quantity,
                product.ReorderLevel
            );

            return Results.Ok(response);
        })
        .WithName("GetProduct");

        // POST /products
        app.MapPost("/products", async (
            CreateProductDto newProduct,
            HttpRequest request,
            InventoryContext dbContext,
            CancellationToken cancellationToken) =>
        {
            if (!TryReadSource(request, out var source))
            {
                return Results.BadRequest("X-Inventory-Source must be Manual, Jarvis or Import.");
            }

            if (string.IsNullOrWhiteSpace(newProduct.Name) ||
                string.IsNullOrWhiteSpace(newProduct.Sku))
            {
                return Results.BadRequest("Name and SKU are required.");
            }

            string name = newProduct.Name.Trim();
            string sku = newProduct.Sku.Trim();

            if (name.Length > 100 || sku.Length > 50)
            {
                return Results.BadRequest(
                    "Name must be at most 100 characters and SKU at most 50."
                );
            }

            if (newProduct.Price < 0 ||
                newProduct.Price > 999999999.99m ||
                newProduct.Quantity < 0 ||
                newProduct.ReorderLevel < 0)
            {
                return Results.BadRequest(
                    "Price must be between 0 and 999999999.99. " +
                    "Quantity and ReorderLevel cannot be negative."
                );
            }

            bool categoryExists = await dbContext.Categories
                .AnyAsync(c => c.Id == newProduct.CategoryId);

            if (!categoryExists)
            {
                return Results.BadRequest("Category does not exist.");
            }

            bool skuExists = await dbContext.Products
                .AnyAsync(p => p.Sku == sku);

            if (skuExists)
            {
                return Results.Conflict("This SKU already exists.");
            }

            Product product = new()
            {
                Name = name,
                Sku = sku,
                CategoryId = newProduct.CategoryId,
                Price = newProduct.Price,
                Quantity = newProduct.Quantity,
                ReorderLevel = newProduct.ReorderLevel
            };

            dbContext.Products.Add(product);

            RecordStockChange(
                dbContext, product, 0, product.Quantity,
                StockMovementType.StockIn, source, "Initial stock on product creation."
            );

            var saveError = await SaveProductAndHistoryAsync(dbContext, cancellationToken);
            if (saveError is not null)
            {
                return saveError;
            }

            ProductDetailsDto response = new(
                product.Id,
                product.Name,
                product.Sku,
                product.CategoryId,
                product.Price,
                product.Quantity,
                product.ReorderLevel
            );

            return Results.CreatedAtRoute(
                "GetProduct",
                new { id = product.Id },
                response
            );
        });

        // PUT /products/{id}
        app.MapPut("/products/{id:int}", async (
            int id,
            UpdateProductDto updatedProduct,
            HttpRequest request,
            InventoryContext dbContext,
            CancellationToken cancellationToken) =>
        {
            if (!TryReadSource(request, out var source))
            {
                return Results.BadRequest("X-Inventory-Source must be Manual, Jarvis or Import.");
            }

            if (!TryReadExpectedQuantity(request, out var expectedQuantity))
            {
                return Results.BadRequest("X-Expected-Quantity must be a non-negative whole number.");
            }

            var product = await dbContext.Products.FindAsync(id);

            if (product is null)
            {
                return Results.NotFound();
            }

            if (expectedQuantity.HasValue && product.Quantity != expectedQuantity.Value)
            {
                return StockConflict();
            }

            if (string.IsNullOrWhiteSpace(updatedProduct.Name) ||
                string.IsNullOrWhiteSpace(updatedProduct.Sku))
            {
                return Results.BadRequest("Name and SKU are required.");
            }

            string name = updatedProduct.Name.Trim();
            string sku = updatedProduct.Sku.Trim();

            if (name.Length > 100 || sku.Length > 50)
            {
                return Results.BadRequest(
                    "Name must be at most 100 characters and SKU at most 50."
                );
            }

            if (updatedProduct.Price < 0 ||
                updatedProduct.Price > 999999999.99m ||
                updatedProduct.Quantity < 0 ||
                updatedProduct.ReorderLevel < 0)
            {
                return Results.BadRequest(
                    "Price must be between 0 and 999999999.99. " +
                    "Quantity and ReorderLevel cannot be negative."
                );
            }

            bool categoryExists = await dbContext.Categories
                .AnyAsync(c => c.Id == updatedProduct.CategoryId);

            if (!categoryExists)
            {
                return Results.BadRequest("Category does not exist.");
            }

            bool skuExists = await dbContext.Products
                .AnyAsync(p => p.Sku == sku && p.Id != id);

            if (skuExists)
            {
                return Results.Conflict("This SKU already exists.");
            }

            int quantityBefore = product.Quantity;

            product.Name = name;
            product.Sku = sku;
            product.CategoryId = updatedProduct.CategoryId;
            product.Price = updatedProduct.Price;
            product.Quantity = updatedProduct.Quantity;
            product.ReorderLevel = updatedProduct.ReorderLevel;

            RecordStockChange(
                dbContext, product, quantityBefore, product.Quantity,
                StockMovementType.Adjustment, source, "Stock quantity changed through product update."
            );

            var saveError = await SaveProductAndHistoryAsync(dbContext, cancellationToken);
            if (saveError is not null)
            {
                return saveError;
            }

            return Results.NoContent();
        });

        // DELETE /products/{id}
        app.MapDelete("/products/{id:int}", async (
            int id,
            HttpRequest request,
            InventoryContext dbContext,
            CancellationToken cancellationToken) =>
        {
            if (!TryReadSource(request, out var source))
            {
                return Results.BadRequest("X-Inventory-Source must be Manual, Jarvis or Import.");
            }

            if (!TryReadExpectedQuantity(request, out var expectedQuantity))
            {
                return Results.BadRequest("X-Expected-Quantity must be a non-negative whole number.");
            }

            var product = await dbContext.Products.FindAsync(id);
            if (product is null)
            {
                return Results.NotFound();
            }

            if (expectedQuantity.HasValue && product.Quantity != expectedQuantity.Value)
            {
                return StockConflict();
            }

            // The snapshot survives deletion. Existing history links are set
            // to null by the database's ON DELETE SET NULL foreign key.
            RecordStockChange(
                dbContext, product, product.Quantity, 0,
                StockMovementType.StockOut, source, "Remaining stock removed when product was deleted.",
                keepProductLink: false
            );

            dbContext.Products.Remove(product);

            var saveError = await SaveProductAndHistoryAsync(dbContext, cancellationToken);
            if (saveError is not null)
            {
                return saveError;
            }

            return Results.NoContent();
        });
    }

    private static void RecordStockChange(
        InventoryContext dbContext,
        Product product,
        int quantityBefore,
        int quantityAfter,
        StockMovementType type,
        StockMovementSource source,
        string reason,
        bool keepProductLink = true)
    {
        if (quantityBefore == quantityAfter)
        {
            return;
        }

        dbContext.StockMovements.Add(new StockMovement
        {
            RequestId = Guid.NewGuid(),
            Product = keepProductLink ? product : null,
            ProductName = product.Name,
            ProductSku = product.Sku,
            Type = type,
            QuantityBefore = quantityBefore,
            QuantityChange = quantityAfter - quantityBefore,
            QuantityAfter = quantityAfter,
            Reason = reason,
            Source = source,
            CreatedAtUtc = DateTime.UtcNow
        });
    }

    private static async Task<IResult?> SaveProductAndHistoryAsync(
        InventoryContext dbContext,
        CancellationToken cancellationToken)
    {
        try
        {
            // One SaveChanges call commits product + history in one PostgreSQL
            // transaction. An insert/update/delete failure rolls both back.
            await dbContext.SaveChangesAsync(cancellationToken);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return StockConflict();
        }
        catch (DbUpdateException error)
            when (error.InnerException is PostgresException pg &&
                  pg.SqlState == PostgresErrorCodes.UniqueViolation &&
                  pg.ConstraintName == "IX_Products_Sku")
        {
            return Results.Conflict("This SKU already exists.");
        }
    }

    private static IResult StockConflict() => Results.Conflict(new
    {
        code = "stock_conflict",
        detail = "The product or its stock changed. Reload the current product before submitting again."
    });

    private static bool TryReadSource(HttpRequest request, out StockMovementSource source)
    {
        // A caller-reported channel, not an authenticated user identity.
        source = StockMovementSource.Manual;
        if (!request.Headers.TryGetValue("X-Inventory-Source", out var value))
        {
            return true;
        }

        switch (value.ToString().Trim().ToLowerInvariant())
        {
            case "manual":
                return true;
            case "jarvis":
                source = StockMovementSource.Jarvis;
                return true;
            case "import":
                source = StockMovementSource.Import;
                return true;
            default:
                return false;
        }
    }

    private static bool TryReadExpectedQuantity(HttpRequest request, out int? expectedQuantity)
    {
        expectedQuantity = null;
        if (!request.Headers.TryGetValue("X-Expected-Quantity", out var value))
        {
            // Existing clients remain compatible. Updated clients send their
            // previously loaded quantity to detect stale forms/tool reads.
            return true;
        }

        if (!int.TryParse(value.ToString(), NumberStyles.Integer, CultureInfo.InvariantCulture,
                out int parsed) || parsed < 0)
        {
            return false;
        }

        expectedQuantity = parsed;
        return true;
    }
}
