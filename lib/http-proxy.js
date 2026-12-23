'use strict';

const http = require('http');
const net = require('net');
const tools = require('./tools');

class Proxy {
    constructor(host, port) {
        this._host = host;
        this._port = port;

        console.log(`Created proxy to redirect to ${this._host}:${this._port}`);
    }

    getHost() {
        return this._host;
    }

    getHeaders(request) {
        const headers = {};

        Object.entries(request.headers).forEach(([key, value]) => {
            const trimmedKey = key.trim();

            if (/^[\w!#$%&'*+.^_`|~-]+$/.test(trimmedKey)) {
                headers[trimmedKey] = value;
            } else {
                console.warn(`Invalid header detected: "${key}" (Skipping)`);
            }
        });

        headers.host = request.headers.host;
        headers['x-forwarded-host'] = request.headers.host;
        headers['x-forwarded-proto'] = 'https';
        headers['x-forwarded-port'] = '443';

        return headers;
    }

    respond(request, response) {
        console.log(
            `[Proxy] ${tools.getIp(request)} ${request.headers.host} ${request.url} --> ${this._host}:${this._port}`
        );

        const newReq = http.request(
            {
                host: this._host,
                port: this._port,
                path: request.url,
                method: request.method,
                headers: this.getHeaders(request),
            },
            (newRes) => {
                response.writeHead(newRes.statusCode, newRes.headers);
                newRes.pipe(response);
            }
        );

        newReq.on('error', (err) => {
            console.error('[Proxy] Error forwarding request:', err);

            if (!response.headersSent) {
                response.writeHead(502, {
                    'Content-Type': 'text/plain',
                });
            }

            response.end('Bad Gateway');
        });

        request.pipe(newReq);
    }

upgrade(request, clientSocket, head) {
    // console.log(
    //     `[Proxy WS] ${tools.getIp(request)} ${request.headers.host} ${request.url} --> ${this._host}:${this._port}`
    // );

    const headers = this.getHeaders(request);

    headers.connection = 'Upgrade';
    headers.upgrade = request.headers.upgrade || 'websocket';

    const upstreamSocket = net.connect(
        this._port,
        this._host,
        () => {
            let rawRequest =
                `${request.method} ${request.url} HTTP/${request.httpVersion}\r\n`;

            for (const [key, value] of Object.entries(headers)) {
                if (Array.isArray(value)) {
                    for (const item of value) {
                        rawRequest += `${key}: ${item}\r\n`;
                    }
                } else if (value !== undefined) {
                    rawRequest += `${key}: ${value}\r\n`;
                }
            }

            rawRequest += '\r\n';

            // console.log('[Proxy WS] Sending upstream request:');
            // console.log(rawRequest);

            upstreamSocket.write(rawRequest);

            if (head?.length) {
                upstreamSocket.write(head);
            }
        }
    );

    upstreamSocket.once('data', (data) => {
        // console.log(
        //     '[Proxy WS] Upstream response:',
        //     data.toString('utf8', 0, Math.min(data.length, 500))
        // );

        clientSocket.write(data);

        clientSocket.pipe(upstreamSocket);
        upstreamSocket.pipe(clientSocket);
    });

    upstreamSocket.on('error', (err) => {
        console.error('[Proxy WS] Upstream socket error:', err);
        clientSocket.destroy();
    });

    clientSocket.on('error', (err) => {
        console.error('[Proxy WS] Client socket error:', err);
        upstreamSocket.destroy();
    });

    clientSocket.on('close', () => {
        // console.log('[Proxy WS] Client closed');
    });

    upstreamSocket.on('data', (data) => {
        // console.log(
        //     '[Proxy WS] Upstream data:',
        //     JSON.stringify(data.toString('utf8', 0, Math.min(data.length, 300)))
        // );
    });
}

}

module.exports = Proxy;