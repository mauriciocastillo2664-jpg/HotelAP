using Microsoft.EntityFrameworkCore.Migrations;

namespace Hotel.AccesoDatos.Migraciones;

// El esquema inicial y los procedimientos se instalan con los scripts de HotelBD.
public partial class IndiceHistorialPedidos : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateIndex(
            name: "IX_Pedidos_Cliente_Id",
            table: "PedidosRestaurante",
            columns: new[] { "ClienteId", "Id" });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_Pedidos_Cliente_Id",
            table: "PedidosRestaurante");
    }
}
