using Microsoft.EntityFrameworkCore;
using SmartInventory.Api.Models;

namespace SmartInventory.Api.Data;

public class InventoryContext : DbContext
{
    public InventoryContext(DbContextOptions<InventoryContext> options)
        : base(options)
    {
    }

    public DbSet<Product> Products => Set<Product>();

    public DbSet<Category> Categories => Set<Category>();

    public DbSet<StockMovement> StockMovements => Set<StockMovement>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Product>()
            .HasIndex(product => product.Sku)
            .IsUnique();

        // Reject a stock update/delete if the quantity changed after it was read.
        modelBuilder.Entity<Product>()
            .Property(product => product.Quantity)
            .IsConcurrencyToken();

        var movement = modelBuilder.Entity<StockMovement>();

        movement.HasKey(item => item.Id);

        movement.HasIndex(item => item.RequestId)
            .IsUnique();

        movement.HasIndex(item => new { item.ProductId, item.CreatedAtUtc, item.Id });

        movement.HasIndex(item => new { item.CreatedAtUtc, item.Id });

        movement.Property(item => item.ProductName)
            .HasMaxLength(100)
            .IsRequired();

        movement.Property(item => item.ProductSku)
            .HasMaxLength(50)
            .IsRequired();

        movement.Property(item => item.Reason)
            .HasMaxLength(500)
            .IsRequired();

        movement.Property(item => item.ActorUserId)
            .HasMaxLength(450);

        movement.Property(item => item.Type)
            .HasConversion<string>()
            .HasMaxLength(20);

        movement.Property(item => item.Source)
            .HasConversion<string>()
            .HasMaxLength(20);

        // Materialize stock movement timestamps as UTC.
        movement.Property(item => item.CreatedAtUtc)
            .HasConversion(
                value => value,
                value => DateTime.SpecifyKind(value, DateTimeKind.Utc)
            );

        movement.HasOne(item => item.Product)
            .WithMany()
            .HasForeignKey(item => item.ProductId)
            .OnDelete(DeleteBehavior.SetNull);

        movement.ToTable("StockMovements", table =>
        {
            table.HasCheckConstraint(
                "CK_StockMovements_Quantities",
                "\"QuantityBefore\" BETWEEN 0 AND 2147483647 AND " +
                "\"QuantityAfter\" BETWEEN 0 AND 2147483647 AND " +
                "\"QuantityChange\" <> 0 AND " +
                "\"QuantityAfter\" = \"QuantityBefore\" + \"QuantityChange\""
            );

            table.HasCheckConstraint(
                "CK_StockMovements_Type",
                "(\"Type\" = 'StockIn' AND \"QuantityChange\" > 0) OR " +
                "(\"Type\" = 'StockOut' AND \"QuantityChange\" < 0) OR " +
                "\"Type\" = 'Adjustment'"
            );

            table.HasCheckConstraint(
                "CK_StockMovements_Source",
                "\"Source\" IN ('Manual', 'Jarvis', 'Import')"
            );

            table.HasCheckConstraint(
                "CK_StockMovements_RequestId",
                "\"RequestId\" <> '00000000-0000-0000-0000-000000000000'"
            );

            table.HasCheckConstraint(
                "CK_StockMovements_Reason",
                "length(trim(\"Reason\")) > 0 AND length(\"Reason\") <= 500"
            );

            table.HasCheckConstraint(
                "CK_StockMovements_ProductSnapshot",
                "length(trim(\"ProductName\")) > 0 AND length(\"ProductName\") <= 100 AND " +
                "length(trim(\"ProductSku\")) > 0 AND length(\"ProductSku\") <= 50"
            );
        });
    }
}
