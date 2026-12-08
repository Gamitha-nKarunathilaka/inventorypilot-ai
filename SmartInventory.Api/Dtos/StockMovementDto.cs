using System;

namespace SmartInventory.Api.Dtos;

public record StockMovementDto(
    long Id,
    Guid RequestId,
    int? ProductId,
    string ProductName,
    string ProductSku,
    string Type,
    int QuantityBefore,
    int QuantityChange,
    int QuantityAfter,
    string Reason,
    string Source,
    string? ActorUserId,
    DateTime CreatedAtUtc
);