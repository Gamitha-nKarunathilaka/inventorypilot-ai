using System;

namespace SmartInventory.Api.Models;

public enum StockMovementType
{
    StockIn = 1,
    StockOut = 2,
    Adjustment = 3
}

public enum StockMovementSource
{
    Manual = 1,
    Jarvis = 2,
    Import = 3
}

public class StockMovement
{
    public long Id { get; set; }

    public required Guid RequestId { get; set; }

    public int? ProductId { get; set; }

    public Product? Product { get; set; }

    public required string ProductName { get; set; }

    public required string ProductSku { get; set; }

    public required StockMovementType Type { get; set; }

    public required int QuantityBefore { get; set; }

    public required int QuantityChange { get; set; }

    public required int QuantityAfter { get; set; }

    public required string Reason { get; set; }

    public required StockMovementSource Source { get; set; }

    public string? ActorUserId { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
