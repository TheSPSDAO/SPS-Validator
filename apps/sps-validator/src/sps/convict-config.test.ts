import { validateWebSocketUrl } from './convict-config';

describe('socket URL configuration', () => {
    test.each(['ws://socket.example.com', 'wss://socket.example.com', 'ws://localhost:3000'])('accepts WebSocket URL %s', (url) => {
        expect(() => validateWebSocketUrl(url)).not.toThrow();
    });

    test.each(['http://socket.example.com', 'https://socket.example.com', 'socket.example.com', 'ws://'])('rejects invalid WebSocket URL %s', (url) => {
        expect(() => validateWebSocketUrl(url)).toThrow('must be a WebSocket URL (ws or wss)');
    });
});
