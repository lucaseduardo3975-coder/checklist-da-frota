@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Checklist da Frota - Servidor do notebook
node server.mjs
pause
