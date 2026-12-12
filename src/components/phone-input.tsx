import { useMemo, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DIAL_COUNTRIES, flagUrl } from "@/lib/phone";

function Flag({ code }: { code: string }) {
  return (
    <img
      src={flagUrl(code)}
      alt=""
      width={24}
      height={18}
      loading="lazy"
      className="h-[18px] w-6 shrink-0 object-contain"
      onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
    />
  );
}

/** Phone field with a searchable country picker. Submits `phone_country` and `phone_national`. */
export function PhoneInput({ defaultCountry = "KE" }: { defaultCountry?: string }) {
  const [open, setOpen] = useState(false);
  const [country, setCountry] = useState(defaultCountry);
  const dial = DIAL_COUNTRIES.find((c) => c.code === country)?.dial ?? "";
  const options = useMemo(() => {
    if (!open) return [];
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    return DIAL_COUNTRIES.map((c) => ({ ...c, name: names.of(c.code) ?? c.code })).sort((a, b) => a.name.localeCompare(b.name));
  }, [open]);

  return (
    <div>
      <span className="block text-center text-xs font-medium text-muted-foreground">Phone number</span>
      <div className="flex items-center gap-2 border-b-2 border-input transition-colors focus-within:border-primary">
        <input type="hidden" name="phone_country" value={country} />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button type="button" aria-label={`Country code +${dial}, change country`} className="flex shrink-0 items-center gap-1.5 rounded-md py-2 pl-1 pr-1.5 text-sm font-medium text-foreground hover:bg-secondary">
              <Flag code={country} />
              <span>+{dial}</span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-0">
            <Command>
              <CommandInput placeholder="Search country or code" />
              <CommandList>
                <CommandEmpty>No country found.</CommandEmpty>
                <CommandGroup>
                  {options.map((c) => (
                    <CommandItem key={c.code} value={`${c.name} ${c.code} +${c.dial}`} onSelect={() => { setCountry(c.code); setOpen(false); }}>
                      <Flag code={c.code} />
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <span className="text-muted-foreground">+{c.dial}</span>
                      {c.code === country && <Check className="h-4 w-4 text-primary" />}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        <input name="phone_national" type="tel" inputMode="tel" autoComplete="tel-national" aria-label="Phone number" placeholder="712 345 678" required className="min-w-0 flex-1 border-0 bg-transparent px-1 py-2 text-sm outline-hidden" />
      </div>
    </div>
  );
}
