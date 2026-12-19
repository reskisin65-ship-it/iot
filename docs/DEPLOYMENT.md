# Deployment

This repository is prepared for local deployment and external staging, but no
public deployment was performed in this environment.

Production recommendations:

1. Run PostgreSQL migration once and retain migrations and backups.
2. Deploy Mosquitto behind a firewall with TLS 8883, password_file and ACL.
3. Deploy Express behind HTTPS/WSS, use a strong `SESSION_SECRET`, and set
   `COOKIE_SECURE=true`.
4. Build and host the Vite frontend on static hosting.
5. Set `VITE_API_BASE_URL` to the deployed API origin.
6. Backup PostgreSQL and test restore before real control use.
7. Keep MQTT credentials out of the frontend and firmware source repository.
   Provision a unique broker identity and ACL for each device, and deliver its
   credentials through a secure channel.
