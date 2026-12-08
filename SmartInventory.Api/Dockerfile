FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY SmartInventory.Api.csproj ./
RUN dotnet restore SmartInventory.Api.csproj

COPY . .
RUN dotnet publish SmartInventory.Api.csproj -c Release -o /out --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app

COPY --from=build /out .
USER $APP_UID
ENV ASPNETCORE_HTTP_PORTS=10000
EXPOSE 10000

ENTRYPOINT ["dotnet", "SmartInventory.Api.dll"]