import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { CardFace } from "@/components/real-card-face";
import { cardNumberText } from "@/lib/cards";

afterEach(cleanup);
it("never substitutes invented digits for missing provider information", () => {
  expect(cardNumberText(null, "4321", true)).toBe("•••• •••• •••• 4321");
  expect(cardNumberText("invalid", "4321", true)).toBe("•••• •••• •••• 4321");
});
it("reveals only the supplied provider details and removes them when the eye is clicked again", () => {
  function Example() {
    const [shown, setShown] = useState(false);
    return <CardFace c={{ label: "Shopping", holder_name: null, last4: "4242", currency: "USD", frozen: false, template: "classic", color: null, bg_image: null, logo_url: null }} expiry="12/30" secrets={shown ? { number: "4242424242424242", cvc: "123", holder: "Test Holder" } : null} onReveal={() => setShown(!shown)} />;
  }
  render(<Example />);
  expect(screen.queryByText("4242 4242 4242 4242")).not.toBeInTheDocument();
  expect(screen.queryByText("123")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show card information" }));
  expect(screen.getByText("4242 4242 4242 4242")).toBeInTheDocument();
  expect(screen.getByText("123")).toBeInTheDocument();
  expect(screen.getByText("12/30")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Hide card information" }));
  expect(screen.queryByText("4242 4242 4242 4242")).not.toBeInTheDocument();
  expect(screen.queryByText("123")).not.toBeInTheDocument();
  expect(screen.queryByText("12/30")).not.toBeInTheDocument();
});