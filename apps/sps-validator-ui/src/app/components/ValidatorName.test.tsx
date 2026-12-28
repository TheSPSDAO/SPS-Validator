import { render, screen } from '@testing-library/react';
import { ValidatorName } from './ValidatorName';

test('stored URLs outside HTTP(S) are not rendered as links', () => {
    const { rerender } = render(<ValidatorName account_name="validator" api_url="ftp://example.test" post_url="ftp://example.test/post" />);
    expect(screen.queryAllByRole('link')).toHaveLength(0);

    rerender(<ValidatorName account_name="validator" api_url="https://example.test/" post_url="http://example.test/post" />);
    expect(screen.getByRole('link', { name: 'api' }).getAttribute('href')).toBe('https://example.test/status');
    expect(screen.getByRole('link', { name: 'peakd post' }).getAttribute('href')).toBe('http://example.test/post');
});
