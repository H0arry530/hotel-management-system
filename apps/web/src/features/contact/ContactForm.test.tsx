import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@grandhaven/shared/test/render';
import { http, HttpResponse, server } from '../../test/server';
import { ContactForm } from './ContactForm';

describe('ContactForm', () => {
  it('validates, sends, then clears the form', async () => {
    let sent: unknown;
    server.use(
      http.post('/api/contact', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ ok: true }, { status: 201 });
      }),
    );
    const { user } = renderWithProviders(<ContactForm />);
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByText('Please enter your name.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Name'), 'Bola');
    await user.type(screen.getByLabelText('Email'), 'bola@example.com');
    await user.type(screen.getByLabelText('Message'), 'Do you have a conference room?');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText(/received your message/)).toBeInTheDocument();
    expect(sent).toEqual({
      name: 'Bola',
      email: 'bola@example.com',
      phone: '',
      message: 'Do you have a conference room?',
    });
    expect(screen.getByLabelText('Name')).toHaveValue('');
  });

  it('shows server errors', async () => {
    server.use(http.post('/api/contact', () => HttpResponse.json({ error: 'Too many requests.' }, { status: 429 })));
    const { user } = renderWithProviders(<ContactForm />);
    await user.type(screen.getByLabelText('Name'), 'Bola');
    await user.type(screen.getByLabelText('Email'), 'bola@example.com');
    await user.type(screen.getByLabelText('Message'), 'Hello there');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests.');
  });
});
