# Start the DSH web development loop (build + watch + foreground server).
set windows-shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

# Show the usage guide without starting a server.
default:
    @node scripts/dev.mjs --help

# Serve the profile in the foreground; refuses to start over a running panel or a stale profile.
dev *args:
    @node scripts/dev.mjs {{args}}

# Catch the profile up with the repository, then serve it (stops the panel first).
sync *args:
    @node scripts/vivy-dsh.mjs stop
    @node scripts/setup-components.mjs
    @node scripts/dev.mjs {{args}}
