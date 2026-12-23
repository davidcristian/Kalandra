"""Reads the value that a line of a stat description is for."""

from numpy.strings import isdigit

from constants.known_stats import TIME_LOST_HISTORIC_JEWEL


def value_index(id: int) -> int:
    """Returns the position of the placeholder that a matcher's value comes from."""
    LOOKUP = {
        TIME_LOST_HISTORIC_JEWEL: 1,
    }
    if id in LOOKUP:
        return LOOKUP[id]
    return 0


def parse_value(value_placeholders: tuple[str, ...], id: int) -> int | None:
    """Returns the value that a description line is for, or None for a line with a range of values."""
    if not value_placeholders or len(value_placeholders) == 0:
        return None
    index = value_index(id)
    placeholder = value_placeholders[index]
    if placeholder.isdigit() or (
        placeholder.startswith("-") and isdigit(placeholder[1:])
    ):
        return int(placeholder)
    if id == 2342939473 or id == 4267306471:
        # current_energy_shield_%_as_elemental_damage_reduction and viper_strike_dual_wield_damage_+%_final
        return None

    if id == 2055966527 and value_placeholders == ("#", "#", "!0"):
        # The line # # !0 "[Attack|Attacks] cannot cause [Bleeding|Bleeding]" of bleed_on_hit_with_attacks_%
        return 0

    mapping = {
        "!0": 0,
        "100|#": 100,
        "#|-100": -100,
        "2147483646|#": 2147483646,
        "101|#": 100,
        "#|1": 1,
        "99|100": 100,
        "10|19": 1,
        "10|#": 10,
        "15|24": 1,
        "99|#": 100,
        "5|#": 1,
    }
    return mapping.get(placeholder)
