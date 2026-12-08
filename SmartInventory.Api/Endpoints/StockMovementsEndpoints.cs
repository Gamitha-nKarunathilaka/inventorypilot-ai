using Microsoft.EntityFrameworkCore;
using SmartInventory.Api.Data;
using SmartInventory.Api.Dtos;

namespace SmartInventory.Api.Endpoints;

public static class StockMovementsEndpoints
{
    public static void MapStockMovementsEndpoints(this WebApplication app)
    {
        app.MapGet("/stock-movements", async (
            int? productId,
            long? beforeId,
            int? take,
            InventoryContext dbContext,
            CancellationToken cancellationToken) =>
        {
            int pageSize = take ?? 50;
            if (pageSize < 1 || pageSize > 100 || productId is <= 0 || beforeId is <= 0)
            {
                return Results.BadRequest("take must be 1–100; productId and beforeId must be positive.");
            }

            var query = dbContext.StockMovements.AsNoTracking();
            if (productId.HasValue)
            {
                query = query.Where(item => item.ProductId == productId.Value);
            }

            if (beforeId.HasValue)
            {
                query = query.Where(item => item.Id < beforeId.Value);
            }

            var rows = await query
                .OrderByDescending(item => item.Id)
                .Take(pageSize + 1)
                .ToListAsync(cancellationToken);

            bool hasMore = rows.Count > pageSize;
            var items = rows.Take(pageSize).Select(item => new StockMovementDto(
                item.Id,
                item.RequestId,
                item.ProductId,
                item.ProductName,
                item.ProductSku,
                item.Type.ToString(),
                item.QuantityBefore,
                item.QuantityChange,
                item.QuantityAfter,
                item.Reason,
                item.Source.ToString(),
                item.ActorUserId,
                item.CreatedAtUtc
            )).ToArray();

            return Results.Ok(new
            {
                items,
                hasMore,
                nextBeforeId = hasMore ? (long?)items[^1].Id : null
            });
        });
    }
}
