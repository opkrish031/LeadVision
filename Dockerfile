# Use a Node image with Puppeteer dependencies pre-installed
FROM ghcr.io/puppeteer/puppeteer:latest

# Set working directory
WORKDIR /app

# Switch to root to fix permissions if needed
USER root

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy project files
COPY . .

# Adjust permissions for the puppeteer user
RUN chown -R pptruser:pptruser /app

# Switch back to the non-root user provided by the base image
USER pptruser

# Expose the port leadVision runs on
EXPOSE 3000

# Start the engine
CMD ["node", "server.js"]
